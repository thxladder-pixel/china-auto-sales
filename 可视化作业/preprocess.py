import json
import math
from pathlib import Path

import pandas as pd


ROOT = Path(__file__).resolve().parent
DATA_FILE = next(ROOT.glob("*.xlsx"))
OUT_DIR = ROOT / "data"
OUT_FILE = OUT_DIR / "processed.json"
SEGMENT_MAP_FILE = OUT_DIR / "model_segment_mapping.csv"


FACTION_MAP = {
    "自主品牌": [
        "比亚迪",
        "吉利汽车",
        "长安汽车",
        "奇瑞汽车",
        "上汽通用五菱",
        "长城汽车",
        "广汽埃安",
        "红旗",
        "理想汽车",
        "蔚来",
        "小鹏汽车",
        "零跑汽车",
        "极氪",
        "AITO",
        "问界",
        "深蓝汽车",
        "岚图汽车",
        "哪吒汽车",
    ],
    "德系": ["大众", "奥迪", "宝马", "奔驰", "保时捷"],
    "日系": ["丰田", "本田", "日产", "马自达", "雷克萨斯", "三菱", "斯巴鲁"],
    "美系": ["特斯拉", "别克", "雪佛兰", "福特", "凯迪拉克", "林肯", "Jeep"],
    "韩系": ["现代", "起亚", "捷尼赛思"],
    "法系": ["标致", "雪铁龙", "DS", "雷诺"],
}

NEW_FORCE_KEYWORDS = ["理想", "蔚来", "小鹏", "零跑", "哪吒", "极氪", "AITO", "问界", "岚图", "深蓝"]
NEV_KEYWORDS = ["比亚迪", "特斯拉", "理想", "蔚来", "小鹏", "零跑", "哪吒", "极氪", "AITO", "问界", "广汽埃安"]
LUXURY_KEYWORDS = ["奔驰", "宝马", "奥迪", "雷克萨斯", "凯迪拉克", "保时捷", "沃尔沃", "路虎", "林肯"]
SUV_HINTS = [
    "suv", "cr-v", "crv", "rav4", "urv", "hr-v", "hrv", "cx-5", "cx5", "glc", "gle", "glb",
    "x1", "x3", "x5", "x7", "q2", "q3", "q5", "q7", "q8", "rx", "ux", "nx", "ix",
    "理想l", "问界m", "哈弗", "坦克", "途观", "探岳", "昂科威", "博越", "缤越", "宋", "唐", "元",
    "领克09", "锐界", "皓影", "奇骏", "逍客", "途岳", "途昂", "mpv",
]
SPORTS_HINTS = [
    "跑车", "coupe", "spyder", "cabrio", "roadster", "gt", "gtr", "amg gt", "supra",
    "718", "911", "z4", "mx-5", "m4", "m8", "lc", "mustang", "camaro", "type r",
]


def detect_faction(brand: str) -> str:
    for faction, names in FACTION_MAP.items():
        for n in names:
            if n in brand:
                return faction
    return "其他"


def has_keyword(brand: str, keywords: list[str]) -> bool:
    return any(k in brand for k in keywords)


def safe_records(df: pd.DataFrame) -> list[dict]:
    return [sanitize_json_value(r) for r in df.to_dict("records")]


def sanitize_json_value(value):
    if isinstance(value, dict):
        return {k: sanitize_json_value(v) for k, v in value.items()}
    if isinstance(value, list):
        return [sanitize_json_value(v) for v in value]
    if isinstance(value, float):
        if math.isnan(value) or math.isinf(value):
            return None
        return value
    if value is pd.NA:
        return None
    return value


def to_price_band(price_wan: float | None) -> str:
    if price_wan is None or (isinstance(price_wan, float) and math.isnan(price_wan)):
        return "未知"
    if 1 <= price_wan < 10:
        return "低价(1-10万)"
    if 10 <= price_wan < 15:
        return "中低价(10-15万)"
    if 15 <= price_wan < 25:
        return "中价(15-25万)"
    if 25 <= price_wan < 35:
        return "中高价(25-35万)"
    if price_wan >= 35:
        return "高价(35万以上)"
    return "未知"


def load_model_segment_map() -> pd.DataFrame:
    if not SEGMENT_MAP_FILE.exists():
        OUT_DIR.mkdir(parents=True, exist_ok=True)
        pd.DataFrame(columns=["model", "segment", "source"]).to_csv(SEGMENT_MAP_FILE, index=False, encoding="utf-8-sig")
        return pd.DataFrame(columns=["model", "segment", "source"])
    mp = pd.read_csv(SEGMENT_MAP_FILE, encoding="utf-8-sig")
    for c in ["model", "segment", "source"]:
        if c not in mp.columns:
            mp[c] = None
    mp["model"] = mp["model"].astype(str).str.strip()
    mp["segment"] = mp["segment"].astype(str).str.strip().str.upper()
    mp["segment"] = mp["segment"].replace({"NAN": "", "NONE": ""})
    mp["segment"] = mp["segment"].replace({
        "A": "轿车",
        "B": "SUV",
        "C": "跑车",
        "D": "跑车",
        "SEDAN": "轿车",
        "SUV": "SUV",
        "SPORTS": "跑车",
        "SPORT": "跑车",
    })
    mp = mp[mp["model"] != ""]
    return mp[["model", "segment", "source"]].drop_duplicates(subset=["model"], keep="last")


def infer_segment_from_model(model: str) -> str:
    name = str(model).strip()
    low = name.lower()
    if any(k in low for k in SPORTS_HINTS):
        return "跑车"
    if any(k in low for k in SUV_HINTS):
        return "SUV"
    return "轿车"


def preprocess() -> None:
    xls = pd.ExcelFile(DATA_FILE)
    sheet_names = xls.sheet_names

    # 厂商月度数据（7列）
    brand_sheet = next((s for s in sheet_names if pd.read_excel(DATA_FILE, sheet_name=s, nrows=1).shape[1] == 7), sheet_names[0])
    df = pd.read_excel(DATA_FILE, sheet_name=brand_sheet).copy()
    df.columns = ["year", "month", "rank", "logo", "brand", "sales", "share"]
    df["year"] = pd.to_numeric(df["year"], errors="coerce").astype("Int64")
    df["month"] = pd.to_numeric(df["month"], errors="coerce").astype("Int64")
    df["rank"] = pd.to_numeric(df["rank"], errors="coerce").astype("Int64")
    df["sales"] = pd.to_numeric(df["sales"], errors="coerce")
    df["share"] = (
        df["share"]
        .astype(str)
        .str.replace("%", "", regex=False)
        .str.strip()
    )
    df["share"] = pd.to_numeric(df["share"], errors="coerce") / 100.0
    df = df.dropna(subset=["year", "month", "brand", "sales"]).copy()
    df["year"] = df["year"].astype(int)
    df["month"] = df["month"].astype(int)
    df["rank"] = df["rank"].fillna(999).astype(int)
    df["faction"] = df["brand"].map(detect_faction)
    df["is_new_force"] = df["brand"].map(lambda x: has_keyword(x, NEW_FORCE_KEYWORDS))
    df["is_nev"] = df["brand"].map(lambda x: has_keyword(x, NEV_KEYWORDS))
    df["is_luxury"] = df["brand"].map(lambda x: has_keyword(x, LUXURY_KEYWORDS))
    df["period"] = pd.to_datetime(dict(year=df["year"], month=df["month"], day=1))

    market_monthly = (
        df.groupby(["year", "month", "period"], as_index=False)["sales"]
        .sum()
        .sort_values(["year", "month"])
    )
    market_monthly["yoy"] = market_monthly["sales"].pct_change(12)

    market_yearly = (
        df.groupby("year", as_index=False)["sales"]
        .sum()
        .sort_values("year")
    )
    market_yearly["yoy"] = market_yearly["sales"].pct_change(1)

    monthly_seasonality = (
        market_monthly.groupby("month", as_index=False)["sales"]
        .mean()
        .rename(columns={"sales": "avg_sales"})
    )

    latest_year = int(df["year"].max())
    latest_month = int(df[df["year"] == latest_year]["month"].max())

    latest_snapshot = df[(df["year"] == latest_year) & (df["month"] == latest_month)].copy()
    latest_snapshot = latest_snapshot.sort_values("sales", ascending=False)
    latest_snapshot["share_calc"] = latest_snapshot["sales"] / latest_snapshot["sales"].sum()

    top10_rank_change = (
        df.sort_values(["year", "month", "rank"])
        .groupby(["year", "brand"], as_index=False)
        .agg(avg_rank=("rank", "mean"), annual_sales=("sales", "sum"))
    )
    top10_brands = (
        top10_rank_change[top10_rank_change["year"] == latest_year]
        .sort_values("annual_sales", ascending=False)
        .head(10)["brand"]
        .tolist()
    )
    top10_rank_change = top10_rank_change[top10_rank_change["brand"].isin(top10_brands)]

    brand_yearly = (
        df.groupby(["year", "brand"], as_index=False)
        .agg(sales=("sales", "sum"))
    )
    brand_yearly["share"] = brand_yearly.groupby("year")["sales"].transform(lambda s: s / s.sum())
    brand_yearly = brand_yearly.sort_values(["year", "sales"], ascending=[True, False])

    faction_monthly = (
        df.groupby(["year", "month", "faction"], as_index=False)["sales"]
        .sum()
    )
    faction_monthly["share"] = faction_monthly.groupby(["year", "month"])["sales"].transform(lambda s: s / s.sum())

    new_vs_traditional = (
        df.assign(group=df["is_new_force"].map(lambda x: "新势力" if x else "传统厂商"))
        .groupby(["year", "month", "group"], as_index=False)["sales"]
        .sum()
    )
    new_vs_traditional["share"] = new_vs_traditional.groupby(["year", "month"])["sales"].transform(lambda s: s / s.sum())

    nev_penetration = (
        df.assign(group=df["is_nev"].map(lambda x: "新能源阵营" if x else "非新能源阵营"))
        .groupby(["year", "month", "group"], as_index=False)["sales"]
        .sum()
    )
    total_each_month = nev_penetration.groupby(["year", "month"])["sales"].transform("sum")
    nev_penetration["share"] = nev_penetration["sales"] / total_each_month

    nev_brand_yearly = (
        df[df["is_nev"]]
        .groupby(["year", "brand"], as_index=False)["sales"]
        .sum()
        .sort_values(["year", "sales"], ascending=[True, False])
    )

    luxury_nev = (
        df[df["is_luxury"]]
        .assign(energy=df["is_nev"].map(lambda x: "新能源相关品牌" if x else "传统豪华品牌"))
        .groupby(["year", "month", "energy"], as_index=False)["sales"]
        .sum()
    )

    # 车型月度数据（11列，含价格区间）
    model_sheet = next((s for s in sheet_names if pd.read_excel(DATA_FILE, sheet_name=s, nrows=1).shape[1] >= 11), None)
    if model_sheet is not None:
        model_df = pd.read_excel(DATA_FILE, sheet_name=model_sheet).copy()
        model_df = model_df.iloc[:, :11]
        model_df.columns = [
            "year", "month", "rank", "model", "brand", "sales",
            "price_range", "price_min", "price_max", "price_avg", "misc",
        ]
        model_df["year"] = pd.to_numeric(model_df["year"], errors="coerce")
        model_df["month"] = pd.to_numeric(model_df["month"], errors="coerce")
        model_df["sales"] = pd.to_numeric(model_df["sales"], errors="coerce")
        model_df["price_min"] = pd.to_numeric(model_df["price_min"], errors="coerce")
        model_df["price_max"] = pd.to_numeric(model_df["price_max"], errors="coerce")
        model_df["price_avg"] = pd.to_numeric(model_df["price_avg"], errors="coerce")
        model_df = model_df.dropna(subset=["year", "month", "model", "sales"]).copy()
        model_df["year"] = model_df["year"].astype(int)
        model_df["month"] = model_df["month"].astype(int)
        model_df["price_band"] = model_df["price_avg"].map(to_price_band)

        seg_map = load_model_segment_map()
        model_df["model_key"] = model_df["model"].astype(str).str.strip()
        model_df = model_df.merge(seg_map.rename(columns={"model": "model_key"}), on="model_key", how="left")
        model_df["segment_auto"] = model_df["model_key"].map(infer_segment_from_model)
        model_df["segment"] = model_df["segment"].fillna(model_df["segment_auto"])
        model_df["source"] = model_df["source"].fillna("auto_infer")
        model_df["segment"] = model_df["segment"].fillna("待分类")
        model_df["period"] = pd.to_datetime(dict(year=model_df["year"], month=model_df["month"], day=1)).dt.strftime("%Y-%m")

        model_price_scatter = (
            model_df.groupby(["period", "model", "brand", "price_avg", "price_band"], as_index=False)["sales"]
            .sum()
            .sort_values("sales", ascending=False)
            .head(1200)
        )
        price_band_sales = (
            model_df.groupby(["year", "price_band"], as_index=False)["sales"]
            .sum()
        )
        segment_sales = (
            model_df.groupby(["year", "segment"], as_index=False)["sales"]
            .sum()
            .sort_values(["year", "sales"], ascending=[True, False])
        )
        segment_mapping_status = pd.DataFrame([{
            "mapped_models": int((model_df["segment"] != "待分类").sum()),
            "unmapped_models": int((model_df["segment"] == "待分类").sum()),
            "auto_inferred_models": int((model_df["source"] == "auto_infer").sum()),
            "mapping_file": str(SEGMENT_MAP_FILE.name),
        }])
    else:
        model_price_scatter = pd.DataFrame(columns=["period", "model", "brand", "price_avg", "price_band", "sales"])
        price_band_sales = pd.DataFrame(columns=["year", "price_band", "sales"])
        segment_sales = pd.DataFrame(columns=["year", "segment", "sales"])
        segment_mapping_status = pd.DataFrame([{"mapped_models": 0, "unmapped_models": 0, "mapping_file": str(SEGMENT_MAP_FILE.name)}])

    result = {
        "meta": {
            "source_file": DATA_FILE.name,
            "row_count": int(len(df)),
            "latest_year": latest_year,
            "latest_month": latest_month,
            "data_limitations": [
                "车型分类（轿车/跑车/SUV）依赖 model_segment_mapping.csv 与官网口径维护。",
                "新能源/豪华/派系采用品牌关键词映射，属于近似分组。",
            ],
        },
        "market_monthly": safe_records(market_monthly.assign(period=market_monthly["period"].dt.strftime("%Y-%m"))),
        "market_yearly": safe_records(market_yearly),
        "monthly_seasonality": safe_records(monthly_seasonality),
        "latest_snapshot": safe_records(latest_snapshot[["brand", "sales", "share_calc"]]),
        "top10_rank_change": safe_records(top10_rank_change),
        "brand_yearly": safe_records(brand_yearly),
        "faction_monthly": safe_records(faction_monthly),
        "new_vs_traditional": safe_records(new_vs_traditional),
        "nev_penetration": safe_records(nev_penetration),
        "nev_brand_yearly": safe_records(nev_brand_yearly),
        "luxury_nev": safe_records(luxury_nev),
        "model_price_scatter": safe_records(model_price_scatter),
        "price_band_sales": safe_records(price_band_sales),
        "segment_sales": safe_records(segment_sales),
        "segment_mapping_status": safe_records(segment_mapping_status),
    }

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    OUT_FILE.write_text(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False), encoding="utf-8")
    print(f"已生成: {OUT_FILE}")


if __name__ == "__main__":
    preprocess()
