"""② 날씨 반응 모형 — 날씨가 서울숲 일대 낮 시간 인구를 얼마나 바꾸나 (알고리즘 역설계 문서의 ②)

입력(모두 공개·키 불필요)
  - 서울 열린데이터광장 OA-14991 「서울 생활인구(행정동, 내국인)」 월별 파일, 2024-01 ~ 2025-12
    성수1가1동(행정동코드 11200650): 서울숲 면적의 87%가 이 동에 있고, 동 면적의 31%가 서울숲
    (행정동 경계 vuski/admdongkor ver20250401 × recovery-station/data/park.geojson 중첩으로 확인)
  - Open-Meteo Historical Weather API(ERA5 재분석, CC BY 4.0): 기온·체감온도·강수·풍속 시간값
  - Open-Meteo Air Quality API(CAMS 전지구 모형, CC BY 4.0): PM2.5 시간값 — 실측(에어코리아)이 아니라 모형값
  - 공휴일: python holidays 패키지(KR, 임시공휴일·선거일 포함)
출력: output/weather_model.json (+ data/raw/spop/ 에 동 단위 추출본, 깃허브 제외)
사용: python -I analysis/12_weather_response.py <프로젝트 폴더> [큰 zip 임시 폴더]

방법
  1) 낮 시간(10~19시) 동 인구 ÷ 같은 날 새벽 4시 인구(≈거주자) = '낮 유입 배율'. 거주자 수 변화를 지운다.
  2) log(배율) = 시간×요일유형 고정효과 + 월 고정효과 + 체감온도 구간 + 강수 구간 + PM2.5 구간
     → 계수 = '기준 날씨(체감 15~20℃·비 없음·PM2.5 좋음) 대비 몇 % 변화'. 표준오차는 날짜 군집.
     평일 / 주말·공휴일 따로 추정(서울대공원 사례: 공휴일은 날씨에 덜 민감).
  3) 예측 검증: 2024 학습 → 2025 시험. 기준선(7일 전 같은 시각) · 달력만 쓴 모형 · 달력+날씨 모형의 MAE·MAPE 비교.
  4) 비의 효과: 주말·공휴일 13~16시, 비(1mm 이상) vs 맑음 Welch t검정 + Cohen's d.
한계: 행정동에는 서울숲 밖 주거·상업지도 섞여 있다(동 면적의 69%). 비 오는 날 주민이 집에 머무는 효과도 섞인다.
      공원만의 인원은 Supabase flow_log(서울숲공원 실시간 인구)가 몇 주 쌓이면 같은 방법으로 다시 추정한다."""
import csv, io, json, sys, time, urllib.parse, urllib.request, zipfile
from pathlib import Path
import numpy as np, pandas as pd
sys.stdout.reconfigure(encoding="utf-8")

ROOT = Path(sys.argv[1]); OUT = ROOT/"output"; RAW = ROOT/"data/raw/spop"; RAW.mkdir(parents=True, exist_ok=True)
CACHE = Path(sys.argv[2]) if len(sys.argv) > 2 else RAW; CACHE.mkdir(parents=True, exist_ok=True)
DONG, LAT, LON = "11200650", 37.5435, 127.0388
MONTHS = [f"{y}{m:02d}" for y in (2024, 2025) for m in range(1, 13)]
UA = {"User-Agent": "Mozilla/5.0"}

# ---------- 1. 생활인구(행정동) 내려받아 성수1가1동만 남기기 ----------
def fetch_month(ym):
    dst = RAW/f"spop_{DONG}_{ym}.csv"
    if dst.exists(): return dst
    z = CACHE/f"LOCAL_PEOPLE_DONG_{ym}.zip"
    if not z.exists():
        body = urllib.parse.urlencode({"infId": "OA-14991", "seqNo": "", "seq": ym[2:], "infSeq": "3"}).encode()
        req = urllib.request.Request("https://datafile.seoul.go.kr/bigfile/iot/inf/nio_download.do?&useCache=false", data=body,
                                     headers={**UA, "Referer": "https://data.seoul.go.kr/dataList/OA-14991/S/1/datasetView.do"})
        for i in range(3):
            try: z.write_bytes(urllib.request.urlopen(req, timeout=300).read()); break
            except Exception:
                if i == 2: raise
                time.sleep(5)
    with zipfile.ZipFile(z) as zf:   # 월마다 인코딩이 다름(utf-8 BOM / cp949) → 머리줄로 판별
        with zf.open(zf.namelist()[0]) as fh: first = fh.read(4000)
        try: first.decode("utf-8-sig"); enc = "utf-8-sig"
        except UnicodeDecodeError: enc = "cp949"
    with zipfile.ZipFile(z) as zf, zf.open(zf.namelist()[0]) as fh, open(dst, "w", newline="", encoding="utf8") as fo:
        rd = csv.reader(io.TextIOWrapper(fh, encoding=enc, errors="replace")); head = [h.strip('"﻿ ') for h in next(rd)]; w = csv.writer(fo)
        ix = {k: i for i, k in enumerate(head)}
        kid = [i for k, i in ix.items() if "0세부터9세" in k]
        w.writerow(["date", "hour", "pop", "kids0_9"])
        for r in rd:
            if r[ix["행정동코드"]] == DONG:
                w.writerow([r[0], int(r[1]), float(r[ix["총생활인구수"]]), sum(float(r[i] or 0) for i in kid)])
    z.unlink()   # 원본 zip(55MB)은 지우고 동 추출본만 남김 — 다시 필요하면 같은 주소에서 다시 받음
    return dst

pop = []
for ym in MONTHS:
    pop.append(pd.read_csv(fetch_month(ym), dtype={"date": str})); print("생활인구", ym, len(pop[-1]))
pop = pd.concat(pop)
pop["ts"] = pd.to_datetime(pop["date"], format="%Y%m%d") + pd.to_timedelta(pop["hour"], unit="h")

# ---------- 2. 날씨·대기(Open-Meteo) ----------
def om(base, vars_, a="2024-01-01", b="2025-12-31"):
    q = urllib.parse.urlencode({"latitude": LAT, "longitude": LON, "start_date": a, "end_date": b, "hourly": ",".join(vars_), "timezone": "Asia/Seoul"})
    d = json.loads(urllib.request.urlopen(urllib.request.Request(f"{base}?{q}", headers=UA), timeout=120).read())
    f = pd.DataFrame(d["hourly"]); f["ts"] = pd.to_datetime(f.pop("time")); return f
wf = RAW/"weather.csv"
if wf.exists(): wx = pd.read_csv(wf, parse_dates=["ts"])
else:
    wx = om("https://archive-api.open-meteo.com/v1/archive", ["temperature_2m", "apparent_temperature", "precipitation", "wind_speed_10m"])
    wx = wx.merge(om("https://air-quality-api.open-meteo.com/v1/air-quality", ["pm2_5"]), on="ts", how="left"); wx.to_csv(wf, index=False)

import holidays
HOL = set(holidays.KR(years=[2024, 2025]).keys())
df = pop.merge(wx, on="ts", how="inner")
df["d"] = df["ts"].dt.normalize()
df["dtype"] = np.where(df["d"].dt.date.isin(HOL) | (df["ts"].dt.dayofweek == 6), "휴일", np.where(df["ts"].dt.dayofweek == 5, "토", "평일"))
night = df[df["hour"] == 4].set_index("d")["pop"]
df["night"] = df["d"].map(night)
df["lr"] = np.log(df["pop"] / df["night"])
day = df[df["hour"].between(10, 19)].dropna(subset=["lr", "apparent_temperature", "precipitation"]).copy()

AT_BINS = [-99, -5, 0, 5, 10, 15, 20, 25, 28, 31, 33, 99]
AT_LAB = ["-5℃ 미만", "-5~0", "0~5", "5~10", "10~15", "15~20", "20~25", "25~28", "28~31", "31~33", "33℃ 이상"]
day["at"] = pd.cut(day["apparent_temperature"], AT_BINS, labels=AT_LAB, right=False)
day["rain"] = pd.cut(day["precipitation"], [-1, .1, 1, 5, 999], labels=["없음", "0.1~1mm", "1~5mm", "5mm 이상"], right=False)
day["pm"] = pd.cut(day["pm2_5"].fillna(-1), [-2, 0, 16, 36, 76, 9999], labels=["결측", "좋음(0~15)", "보통(16~35)", "나쁨(36~75)", "매우나쁨(76~)"], right=False)

# ---------- 3. 효과 추정(로그 선형, 날짜 군집 표준오차) ----------
import statsmodels.formula.api as smf
REF = {"at": "15~20", "rain": "없음", "pm": "좋음(0~15)"}
FORM = ("lr ~ C(hour) + C(month) + C(at, Treatment('15~20')) + C(rain, Treatment('없음')) + C(pm, Treatment('좋음(0~15)'))")
day["month"] = day["ts"].dt.month

RAIN_LAB = ["없음", "0.1~5mm", "5~20mm", "20mm 이상"]
def fit(sub, name):
    # 하루 = 관측 1개: 같은 날의 시간들은 서로 독립이 아니므로 낮(10~19시) 평균으로 묶어 추정(HC3 표준오차)
    g = sub.groupby("d").agg(lr=("lr", "mean"), atv=("apparent_temperature", "mean"), pr=("precipitation", "sum"),
                             pmv=("pm2_5", "mean"), month=("month", "first"), dtype=("dtype", "first")).reset_index()
    g["at"] = pd.cut(g["atv"], AT_BINS, labels=AT_LAB, right=False)
    g["rain"] = pd.cut(g["pr"], [-1, .1, 5, 20, 9999], labels=RAIN_LAB, right=False)
    g["pm"] = pd.cut(g["pmv"].fillna(-1), [-2, 0, 16, 36, 76, 9999], labels=["결측", "좋음(0~15)", "보통(16~35)", "나쁨(36~75)", "매우나쁨(76~)"], right=False)
    sub = g
    form = "lr ~ C(month) + C(at, Treatment('15~20')) + C(rain, Treatment('없음')) + C(pm, Treatment('좋음(0~15)'))" + (" + C(dtype)" if sub["dtype"].nunique() > 1 else "")
    m = smf.ols(form, data=sub).fit(cov_type="HC3")
    eff = {}
    for var, lab in (("at", AT_LAB), ("rain", RAIN_LAB), ("pm", ["좋음(0~15)", "보통(16~35)", "나쁨(36~75)", "매우나쁨(76~)"])):
        rows = []
        for l in lab:
            n = int((sub[var] == l).sum())
            if l == REF[var]: rows.append(dict(bin=l, pct=0.0, lo=0.0, hi=0.0, p=None, n=n, ref=True)); continue
            k = [c for c in m.params.index if c.startswith(f"C({var},") and c.endswith(f"[T.{l}]")]
            if not k or n < 8: rows.append(dict(bin=l, pct=None, n=n)); continue
            b, se = m.params[k[0]], m.bse[k[0]]
            rows.append(dict(bin=l, pct=round(100 * (np.exp(b) - 1), 1), lo=round(100 * (np.exp(b - 1.96 * se) - 1), 1),
                             hi=round(100 * (np.exp(b + 1.96 * se) - 1), 1), p=float(f"{m.pvalues[k[0]]:.3g}"), n=n))
        eff[var] = rows
    print(f"[{name}] 날짜 n={len(sub)} R²={m.rsquared:.3f}")
    return dict(days=int(len(sub)), r2=round(m.rsquared, 3), effects=eff)

weekday = fit(day[day["dtype"] == "평일"], "평일")
weekend = fit(day[day["dtype"] != "평일"], "주말·공휴일")

def threshold(res, pct=-5):
    """기준 대비 pct% 이상 줄고(95% 구간 위쪽 끝도 0 미만) 그보다 더운 구간도 계속 줄어드는 첫 체감온도 구간"""
    hot = [r for r in res["effects"]["at"] if r.get("pct") is not None and AT_LAB.index(r["bin"]) > AT_LAB.index("15~20")]
    for i, r in enumerate(hot):
        if all(x["pct"] <= pct and x["hi"] < 0 for x in hot[i:]): return r["bin"]
    return None

# ---------- 4. 예측 검증: 2024 학습 → 2025 시험 ----------
from sklearn.ensemble import HistGradientBoostingRegressor
day["doy"] = day["ts"].dt.dayofyear; day["dcode"] = day["dtype"].map({"평일": 0, "토": 1, "휴일": 2})
lag = df.set_index("ts")["pop"]; day["lag7"] = (day["ts"] - pd.Timedelta(days=7)).map(lag)
v = day.dropna(subset=["lag7", "pm2_5"]).copy()
tr, te = v[v["ts"].dt.year == 2024], v[v["ts"].dt.year == 2025]
CAL = ["hour", "dcode", "month", "doy", "night"]; WX = CAL + ["apparent_temperature", "precipitation", "wind_speed_10m", "pm2_5"]
def score(pred):
    e = (te["pop"] - pred).abs(); return dict(mae=round(float(e.mean())), mape=round(float(100 * (e / te["pop"]).mean()), 2))
val = {"기준선: 7일 전 같은 시각": score(te["lag7"])}
for name, cols in (("달력만(시간·요일·월·새벽 인구)", CAL), ("달력 + 날씨", WX)):
    g = HistGradientBoostingRegressor(max_iter=400, learning_rate=.05, random_state=0).fit(tr[cols], tr["pop"]); val[name] = score(g.predict(te[cols]))
# 주말·공휴일 낮만 따로(공원 방문이 몰리는 시간)
mask = te["dcode"] > 0
for name, cols in (("달력만", CAL), ("달력 + 날씨", WX)):
    g = HistGradientBoostingRegressor(max_iter=400, learning_rate=.05, random_state=0).fit(tr[cols], tr["pop"])
    e = (te["pop"] - g.predict(te[cols])).abs()[mask]; val[f"주말·공휴일만 — {name}"] = dict(mae=round(float(e.mean())), mape=round(float(100 * (e / te["pop"][mask]).mean()), 2))
print("검증", val)

# ---------- 5. 비의 효과 t검정(주말·공휴일 13~16시, 날짜 평균) ----------
from scipy import stats
w = day[(day["dtype"] != "평일") & day["hour"].between(13, 16)].groupby("d").agg(r=("lr", "mean"), p=("precipitation", "sum"))
wet, dry = np.exp(w[w["p"] >= 1]["r"]), np.exp(w[w["p"] == 0]["r"])
t, p = stats.ttest_ind(wet, dry, equal_var=False)
sd = np.sqrt(((len(wet) - 1) * wet.var() + (len(dry) - 1) * dry.var()) / (len(wet) + len(dry) - 2))
rain_test = dict(wet_days=int(len(wet)), dry_days=int(len(dry)), wet_mean=round(float(wet.mean()), 3), dry_mean=round(float(dry.mean()), 3),
                 t=round(float(t), 2), p=float(f"{p:.3g}"), cohen_d=round(float((wet.mean() - dry.mean()) / sd), 2))
print("비 t검정", rain_test)

res = dict(
    title="날씨 반응 모형 — 서울숲 일대(성수1가1동) 낮 유입 배율",
    built=time.strftime("%Y-%m-%d"),
    target="낮(10~19시) 생활인구 ÷ 같은 날 4시 생활인구, 성수1가1동(11200650). 서울숲 면적의 87%가 이 동, 동 면적의 31%가 서울숲",
    period="2024-01-01 ~ 2025-12-31",
    reference="체감 15~20℃ · 비 없음 · PM2.5 좋음(0~15)",
    weekday=weekday, weekend=weekend,
    thresholds=dict(rule="기준 대비 5% 이상 감소(95% 구간 위쪽도 0 미만)가 그 이상 구간에서 계속되는 첫 체감온도 구간",
                    weekday=threshold(weekday), weekend=threshold(weekend), proposal_doc="주제서 예시 31/33℃"),
    validation=dict(split="2024 학습 → 2025 시험, 10~19시", **val),
    rain_ttest=dict(scope="주말·공휴일 13~16시 날짜 평균 배율, 비 1mm 이상 vs 0mm, Welch t검정", **rain_test),
    sources=["서울 열린데이터광장 OA-14991 서울 생활인구(행정동, 내국인) 2024-01~2025-12",
             "Open-Meteo Historical Weather API (ERA5, CC BY 4.0)", "Open-Meteo Air Quality API (CAMS, CC BY 4.0) — 모형값",
             "행정동 경계 vuski/admdongkor ver20250401", "python holidays (KR)"],
    limits=["행정동 단위라 서울숲 밖 주거·상업지 인구가 섞임(동 면적의 69%)",
            "비 오는 날 주민이 집에 머무는 효과가 섞여 비의 감소 효과가 작게 보일 수 있음",
            "PM2.5는 실측이 아닌 CAMS 모형값", "공원만의 인원은 Supabase flow_log가 쌓이면 같은 방법으로 재추정"],
)
OUT.mkdir(exist_ok=True); (OUT/"weather_model.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf8")
print("저장", OUT/"weather_model.json")
