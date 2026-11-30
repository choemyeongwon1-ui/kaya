"""서울숲 장소별 '노출 근거' 수집 — 네이버 검색 API(공식) 블로그·카페·이미지 검색 결과 수(total).

- 쿼리: "서울숲 {장소 이름}" (+ 별칭). 결과 수만 저장하고, 게시자 이름·주소 등 식별정보는 저장하지 않습니다(CLAUDE.md 개인정보 규칙).
- --snippets 를 주면 블로그 최신 100건의 '제목·요약' 텍스트만 따로 저장합니다(감성 분석용, 게시자 정보 제외).
- 키: 네이버 개발자센터(developers.naver.com) → 애플리케이션 등록 → 검색 API. .env 에
    NAVER_CLIENT_ID=...
    NAVER_CLIENT_SECRET=...
  (기본은 프로젝트 폴더의 .env, --env 로 경로 지정). 하루 호출 한도 25,000회.
- 출력: needs/data/exposure_naver.json

실행: python needs/tools/naver_exposure.py --env "C:/.../스마트도시계획_한종/.env" [--snippets]
"""
import argparse, json, os, re, sys, time, urllib.parse, urllib.request
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
NEEDS = HERE.parent
ROOT = NEEDS.parent

# 대시보드 장소(hubs.json + places_extra.json) + 웹 노출 근거에서 나온, 목록에 없는 장소
EXTRA = [
    {"id": None, "name": "메타세쿼이아길", "alias": ["메타세콰이어길"]},
    {"id": None, "name": "튤립", "alias": ["튤립정원"]},
    {"id": None, "name": "조각공원", "alias": []},
]
ALIAS = {   # 블로그에서 흔히 쓰는 이름
    "mirror-pond": ["거울연못"], "horse-plaza": ["군마상"], "deer": ["사슴", "꽃사슴"], "lake": ["서울숲 호수"],
    "water-museum": ["수도박물관"], "kids-cafe": ["키즈카페"], "visitor": ["방문자센터"], "culture-ctr": ["복합문화센터"],
    "courts": ["농구장"], "hangang-observatory": ["한강 전망대"], "bird-hide": ["조류관찰"],
}


def load_env(path):
    if path and Path(path).is_file():
        for line in Path(path).read_text(encoding="utf-8").splitlines():
            m = re.match(r"\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$", line)
            if m and m.group(1) not in os.environ:
                os.environ[m.group(1)] = m.group(2).strip().strip('"').strip("'")


def places():
    hubs = json.loads((ROOT / "data" / "hubs.json").read_text(encoding="utf-8"))
    hubs = hubs if isinstance(hubs, list) else hubs.get("hubs", [])
    extra = json.loads((NEEDS / "data" / "places_extra.json").read_text(encoding="utf-8")).get("items", [])
    out = []
    for p in hubs + extra:
        if p.get("type") == "gate":
            continue
        name = re.sub(r"\(.*?\)", "", p["name"]).replace("서울숲 ", "").strip()
        out.append({"id": p["id"], "name": name, "alias": ALIAS.get(p["id"], [])})
    return out + EXTRA


def search(kind, query, cid, sec, display=1, start=1):
    url = f"https://openapi.naver.com/v1/search/{kind}.json?" + urllib.parse.urlencode({"query": query, "display": display, "start": start, "sort": "date"})
    req = urllib.request.Request(url, headers={"X-Naver-Client-Id": cid, "X-Naver-Client-Secret": sec})
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode("utf-8"))


def strip_html(s):
    return re.sub(r"<[^>]+>", "", s or "").replace("&quot;", '"').replace("&amp;", "&").strip()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--env", default=str(ROOT / ".env"))
    ap.add_argument("--snippets", action="store_true")
    a = ap.parse_args()
    load_env(a.env)
    cid, sec = os.environ.get("NAVER_CLIENT_ID"), os.environ.get("NAVER_CLIENT_SECRET")
    if not cid or not sec:
        sys.exit("NAVER_CLIENT_ID / NAVER_CLIENT_SECRET 이 .env 에 없습니다 (developers.naver.com 에서 검색 API 키 발급)")

    rows, snips = [], {}
    for p in places():
        best = None
        for nm in [p["name"], *p["alias"]]:
            q = f"서울숲 {nm}"
            r = {"query": q}
            for kind in ("blog", "cafearticle", "image"):
                try:
                    r[kind] = search(kind, q, cid, sec).get("total", 0)
                except Exception as e:   # 한 쿼리가 실패해도 계속
                    r[kind] = None; r["error"] = str(e)
                time.sleep(0.12)
            if best is None or (r.get("blog") or 0) > (best.get("blog") or 0):
                best = r
        rows.append({"id": p["id"], "name": p["name"], **best})
        if a.snippets:
            got = []
            for start in (1, 51):
                try:
                    for it in search("blog", best["query"], cid, sec, display=50, start=start).get("items", []):
                        got.append({"title": strip_html(it.get("title")), "text": strip_html(it.get("description")), "date": it.get("postdate")})   # 게시자 정보는 버림
                except Exception:
                    break
                time.sleep(0.12)
            snips[p["id"] or p["name"]] = got
        print(f"{p['name']:<16} blog {best.get('blog')}  cafe {best.get('cafearticle')}  image {best.get('image')}")

    rows.sort(key=lambda x: -(x.get("blog") or 0))
    out = {"note": "네이버 검색 API 결과 수(total). 쿼리 '서울숲 {이름}', 별칭 중 블로그 수가 가장 큰 쿼리를 씀. 같은 글이 여러 장소에 겹쳐 셀 수 있고, 이름이 흔한 장소(사슴·튤립 등)는 부풀 수 있음.",
           "collected": date.today().isoformat(), "source": "NAVER Search API (blog, cafearticle, image)", "items": rows}
    (NEEDS / "data" / "exposure_naver.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    if a.snippets:
        (NEEDS / "data" / "exposure_naver_snippets.json").write_text(json.dumps({"note": "블로그 제목·요약만(게시자 정보 없음). 감성 분석용, 외부 공개 금지", "items": snips}, ensure_ascii=False), encoding="utf-8")
    print("saved", NEEDS / "data" / "exposure_naver.json")


if __name__ == "__main__":
    main()
