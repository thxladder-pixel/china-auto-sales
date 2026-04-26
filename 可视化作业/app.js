const fmtNum = (n) => (n ?? 0).toLocaleString("zh-CN");
const fmtPct = (v) => (v == null || Number.isNaN(v) ? "-" : `${(v * 100).toFixed(2)}%`);
const PRICE_BANDS = ["低价(1-10万)", "中低价(10-15万)", "中价(15-25万)", "中高价(25-35万)", "高价(35万以上)"];

function groupBy(arr, key) {
  return arr.reduce((m, it) => {
    const k = typeof key === "function" ? key(it) : it[key];
    if (!m[k]) m[k] = [];
    m[k].push(it);
    return m;
  }, {});
}

function initChart(id) {
  return echarts.init(document.getElementById(id), null, { renderer: "canvas" });
}

async function main() {
  const resp = await fetch("./data/processed.json");
  const data = await resp.json();

  const { latest_year: latestYear, latest_month: latestMonth } = data.meta;
  document.getElementById("metaInfo").textContent =
    `数据源：${data.meta.source_file} | 时间范围：${Math.min(...data.market_yearly.map(d => d.year))}-${latestYear} | 统计截至：${latestYear}-${String(latestMonth).padStart(2, "0")}`;

  const monthly = data.market_monthly;
  const yearly = data.market_yearly;
  const latestMonthly = monthly[monthly.length - 1];
  const latestYearly = yearly[yearly.length - 1];

  document.getElementById("kpiLatestSales").textContent = fmtNum(latestMonthly.sales);
  document.getElementById("kpiLatestYoy").textContent = fmtPct(latestMonthly.yoy);
  document.getElementById("kpiYearSales").textContent = fmtNum(latestYearly.sales);
  document.getElementById("kpiYearYoy").textContent = fmtPct(latestYearly.yoy);

  initChart("marketArea").setOption({
    title: { text: "年度销量走势对比（面积图）", textStyle: { color: "#dbe6ff" } },
    tooltip: { trigger: "axis" },
    xAxis: { type: "category", data: monthly.map(d => d.period), axisLabel: { color: "#9fb0d1" } },
    yAxis: { type: "value", axisLabel: { color: "#9fb0d1" } },
    series: [{ name: "总销量", type: "line", areaStyle: {}, data: monthly.map(d => d.sales), smooth: true }],
  });

  initChart("marketBar").setOption({
    title: { text: "月度销量季节性分析（柱状图）", textStyle: { color: "#dbe6ff" } },
    tooltip: {},
    xAxis: { type: "category", data: data.monthly_seasonality.map(d => `${d.month}月`), axisLabel: { color: "#9fb0d1" } },
    yAxis: { type: "value", axisLabel: { color: "#9fb0d1" } },
    series: [{ type: "bar", data: data.monthly_seasonality.map(d => d.avg_sales), itemStyle: { color: "#66d9ef" } }],
  });

  initChart("marketYoy").setOption({
    title: { text: "同比增长率分析（折线图）", textStyle: { color: "#dbe6ff" } },
    tooltip: { trigger: "axis", valueFormatter: (v) => fmtPct(v) },
    xAxis: { type: "category", data: monthly.map(d => d.period), axisLabel: { color: "#9fb0d1" } },
    yAxis: { type: "value", axisLabel: { formatter: (v) => `${(v * 100).toFixed(0)}%`, color: "#9fb0d1" } },
    series: [{ name: "同比", type: "line", data: monthly.map(d => d.yoy), smooth: true, connectNulls: false }],
  });

  const monthlyWithMom = monthly.map((d, i) => ({
    ...d,
    mom: i === 0 ? null : (d.sales - monthly[i - 1].sales) / (monthly[i - 1].sales || 1),
  }));
  initChart("marketMom").setOption({
    title: { text: "环比增长率分析（折线图）", textStyle: { color: "#dbe6ff" } },
    tooltip: { trigger: "axis", valueFormatter: (v) => fmtPct(v) },
    xAxis: { type: "category", data: monthlyWithMom.map(d => d.period), axisLabel: { color: "#9fb0d1" } },
    yAxis: { type: "value", axisLabel: { formatter: (v) => `${(v * 100).toFixed(2)}%`, color: "#9fb0d1" } },
    series: [{ name: "环比", type: "line", data: monthlyWithMom.map(d => d.mom), smooth: true, connectNulls: false }],
  });

  const sharePieChart = initChart("sharePie");
  const shareYearButtons = document.getElementById("shareYearButtons");
  const shareYears = [...new Set(data.brand_yearly.map((d) => d.year))].sort((a, b) => a - b);
  let activeShareYear = shareYears.includes(latestYear) ? latestYear : shareYears[shareYears.length - 1];
  const shareYearsForButtons = [];
  for (let y = 2015; y <= 2023; y += 1) shareYearsForButtons.push(y);

  const renderSharePieByYear = (year) => {
    const yearRows = data.brand_yearly
      .filter((d) => d.year === year)
      .sort((a, b) => b.sales - a.sales)
      .slice(0, 12);
    sharePieChart.setOption({
      title: { text: `市场份额争夺战（${year}年）`, textStyle: { color: "#dbe6ff" } },
      tooltip: {
        trigger: "item",
        formatter: (p) => `${p.name}<br/>销量: ${fmtNum(p.value)}<br/>份额: ${fmtPct(p.data.share)}`,
      },
      series: [{
        type: "pie",
        radius: ["30%", "70%"],
        data: yearRows.map((d) => ({ name: d.brand, value: d.sales, share: d.share })),
        label: { color: "#dbe6ff" },
      }],
    });
  };

  shareYearsForButtons.forEach((year) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "year-btn";
    btn.textContent = `${year}`;
    btn.disabled = !shareYears.includes(year);
    if (!shareYears.includes(year)) btn.title = "该年份无数据";
    if (year === activeShareYear) btn.classList.add("active");
    btn.addEventListener("click", () => {
      if (!shareYears.includes(year)) return;
      activeShareYear = year;
      [...shareYearButtons.querySelectorAll(".year-btn")].forEach((el) => el.classList.toggle("active", el.textContent === `${year}`));
      renderSharePieByYear(year);
    });
    shareYearButtons.appendChild(btn);
  });
  renderSharePieByYear(activeShareYear);

  const pairChart = initChart("pairCompare");
  const pairBrandButtons = document.getElementById("pairBrandButtons");
  const pairHint = document.getElementById("pairHint");
  const brandsByLatest = data.latest_snapshot.map((d) => d.brand);
  const selectedBrands = [];
  const defaultPair = brandsByLatest.slice(0, 2);
  defaultPair.forEach((b) => selectedBrands.push(b));

  const renderPairCompare = () => {
    if (selectedBrands.length < 2) {
      pairHint.textContent = "请选择两个厂商进行对比";
      pairChart.setOption({
        title: { text: "厂商两两对比（请选择两个厂商）", textStyle: { color: "#dbe6ff" } },
        xAxis: { type: "category", data: yearly.map((d) => d.year), axisLabel: { color: "#9fb0d1" } },
        yAxis: { type: "value", axisLabel: { color: "#9fb0d1" } },
        series: [],
      });
      return;
    }
    const pairMap = groupBy(data.brand_yearly.filter((d) => selectedBrands.includes(d.brand)), "brand");
    pairHint.textContent = `当前对比：${selectedBrands[0]} vs ${selectedBrands[1]}`;
    pairChart.setOption({
      title: { text: `厂商两两对比（${selectedBrands[0]} vs ${selectedBrands[1]}）`, textStyle: { color: "#dbe6ff" } },
      tooltip: { trigger: "axis" },
      legend: { textStyle: { color: "#9fb0d1" } },
      xAxis: { type: "category", data: yearly.map((d) => d.year), axisLabel: { color: "#9fb0d1" } },
      yAxis: { type: "value", axisLabel: { color: "#9fb0d1" } },
      series: selectedBrands.map((b) => ({
        name: b,
        type: "bar",
        data: yearly.map((y) => (pairMap[b] || []).find((it) => it.year === y.year)?.sales || 0),
      })),
    });
  };

  const toggleBrand = (brand) => {
    const idx = selectedBrands.indexOf(brand);
    if (idx >= 0) {
      selectedBrands.splice(idx, 1);
    } else if (selectedBrands.length < 2) {
      selectedBrands.push(brand);
    } else {
      selectedBrands.shift();
      selectedBrands.push(brand);
    }
    [...pairBrandButtons.querySelectorAll(".year-btn")].forEach((el) => {
      el.classList.toggle("active", selectedBrands.includes(el.dataset.brand));
    });
    renderPairCompare();
  };

  brandsByLatest.slice(0, 20).forEach((brand) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "year-btn";
    btn.textContent = brand;
    btn.dataset.brand = brand;
    btn.classList.toggle("active", selectedBrands.includes(brand));
    btn.addEventListener("click", () => toggleBrand(brand));
    pairBrandButtons.appendChild(btn);
  });
  renderPairCompare();

  const factionYearly = Object.entries(groupBy(data.faction_monthly, (d) => `${d.year}-${d.faction}`)).map(([k, rows]) => {
    const [year, faction] = k.split("-");
    return { year: +year, faction, sales: rows.reduce((s, r) => s + r.sales, 0) };
  });
  const factionChart = initChart("factionCompare");
  const factionYears = [...new Set(factionYearly.map((d) => d.year))].sort((a, b) => a - b);
  const factionYearsForButtons = [];
  for (let y = 2015; y <= 2023; y += 1) factionYearsForButtons.push(y);
  const factionButtons = document.getElementById("factionYearButtons");
  let activeFactionYear = factionYears.includes(latestYear) ? latestYear : factionYears[factionYears.length - 1];
  const factionColor = {
    自主品牌: "#79d2ff",
    德系: "#7cffb2",
    日系: "#ffd166",
    美系: "#ff8b8b",
    韩系: "#c792ea",
    法系: "#5ec0a5",
    其他: "#b7becf",
  };

  const renderFactionByYear = (year) => {
    const rows = factionYearly.filter((r) => r.year === year).sort((a, b) => b.sales - a.sales);
    const total = rows.reduce((s, r) => s + r.sales, 0) || 1;
    const chartData = rows.map((r) => ({ ...r, share: r.sales / total }));
    factionChart.setOption({
      title: { text: `派系对比（${year}年份额）`, textStyle: { color: "#dbe6ff" } },
      tooltip: {
        trigger: "item",
        formatter: (p) => `${year}年<br/>${p.name}: ${fmtPct(p.data.share)}`,
      },
      xAxis: { type: "category", data: chartData.map((d) => d.faction), axisLabel: { color: "#9fb0d1" } },
      yAxis: { type: "value", axisLabel: { formatter: (v) => `${(v * 100).toFixed(0)}%`, color: "#9fb0d1" } },
      series: [{
        type: "bar",
        data: chartData.map((d) => ({ value: d.share, share: d.share, itemStyle: { color: factionColor[d.faction] || "#b7becf" } })),
      }],
    });
  };

  factionYearsForButtons.forEach((year) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "year-btn";
    btn.textContent = `${year}`;
    btn.disabled = !factionYears.includes(year);
    if (year === activeFactionYear) btn.classList.add("active");
    if (!factionYears.includes(year)) btn.title = "该年份无数据";
    btn.addEventListener("click", () => {
      if (!factionYears.includes(year)) return;
      activeFactionYear = year;
      [...factionButtons.querySelectorAll(".year-btn")].forEach((el) => el.classList.toggle("active", el.textContent === `${year}`));
      renderFactionByYear(year);
    });
    factionButtons.appendChild(btn);
  });
  renderFactionByYear(activeFactionYear);

  const monthKeys = [...new Set(data.new_vs_traditional.map((d) => `${d.year}-${String(d.month).padStart(2, "0")}`))]
    .sort();
  const newVsMap = Object.fromEntries(
    data.new_vs_traditional.map((d) => [`${d.year}-${String(d.month).padStart(2, "0")}-${d.group}`, d.share]),
  );
  initChart("newVsTraditional").setOption({
    title: { text: "新势力 vs 传统厂商（份额走势）", textStyle: { color: "#dbe6ff" } },
    tooltip: {
      trigger: "axis",
      formatter: (params) => {
        const axis = params?.[0]?.axisValueLabel || "";
        const lines = (params || []).map((p) => `${p.seriesName}: ${fmtPct(p.value)}`);
        return `${axis}<br/>${lines.join("<br/>")}`;
      },
    },
    xAxis: { type: "category", data: monthKeys, axisLabel: { color: "#9fb0d1" } },
    yAxis: { type: "value", axisLabel: { formatter: (v) => `${(v * 100).toFixed(2)}%`, color: "#9fb0d1" } },
    series: ["新势力", "传统厂商"].map((g) => ({
      name: g,
      type: "line",
      stack: "share",
      areaStyle: {},
      data: monthKeys.map((k) => newVsMap[`${k}-${g}`] ?? 0),
    })),
  });

  const tableBody = document.querySelector("#topTable tbody");
  const yearButtons = document.getElementById("yearButtons");
  const allYearsInData = [...new Set(data.brand_yearly.map((d) => d.year))].sort((a, b) => a - b);
  const yearsForButtons = [];
  for (let y = 2015; y <= 2023; y += 1) yearsForButtons.push(y);
  const enabledYears = yearsForButtons.filter((y) => allYearsInData.includes(y));
  const fallbackYear = allYearsInData[allYearsInData.length - 1];
  let activeYear = enabledYears.includes(fallbackYear) ? fallbackYear : (enabledYears[enabledYears.length - 1] || fallbackYear);

  const renderTopTableByYear = (year) => {
    tableBody.innerHTML = "";
    data.brand_yearly
      .filter((r) => r.year === year)
      .sort((a, b) => b.sales - a.sales)
      .slice(0, 10)
      .forEach((r) => {
        const tr = document.createElement("tr");
        tr.innerHTML = `<td>${r.year}</td><td>${r.brand}</td><td>${fmtNum(r.sales)}</td><td>${fmtPct(r.share)}</td>`;
        tableBody.appendChild(tr);
      });
  };

  yearsForButtons.forEach((year) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "year-btn";
    btn.textContent = `${year}`;
    btn.disabled = !allYearsInData.includes(year);
    if (!allYearsInData.includes(year)) btn.title = "该年份无数据";
    if (year === activeYear) btn.classList.add("active");
    btn.addEventListener("click", () => {
      if (!allYearsInData.includes(year)) return;
      activeYear = year;
      [...yearButtons.querySelectorAll(".year-btn")].forEach((el) => el.classList.toggle("active", el.textContent === `${year}`));
      renderTopTableByYear(year);
    });
    yearButtons.appendChild(btn);
  });
  renderTopTableByYear(activeYear);

  const segYearly = data.segment_sales || [];
  initChart("matrixBubble").setOption({
    title: { text: "轿车/跑车/SUV 分类销量对比", textStyle: { color: "#dbe6ff" } },
    tooltip: { trigger: "axis" },
    legend: { textStyle: { color: "#9fb0d1" } },
    xAxis: { type: "category", data: [...new Set(segYearly.map((d) => d.year))], axisLabel: { color: "#9fb0d1" } },
    yAxis: { type: "value", axisLabel: { color: "#9fb0d1" } },
    series: ["轿车", "跑车", "SUV", "待分类"].map((seg) => ({
      name: seg,
      type: "bar",
      stack: "segment",
      data: [...new Set(segYearly.map((d) => d.year))].map(
        (y) => segYearly.find((r) => r.year === y && r.segment === seg)?.sales || 0,
      ),
    })),
  });

  const modelScatter = data.model_price_scatter || [];
  const latestPeriod = [...new Set(modelScatter.map((d) => d.period))].sort().slice(-1)[0];
  const latestModelPoints = modelScatter
    .filter((d) => d.period === latestPeriod)
    .sort((a, b) => b.sales - a.sales)
    .slice(0, 120);
  const priceBandIndex = Object.fromEntries(PRICE_BANDS.map((b, i) => [b, i]));
  const mappingStatus = (data.segment_mapping_status && data.segment_mapping_status[0]) || { mapped_models: 0, unmapped_models: 0, auto_inferred_models: 0 };

  initChart("priceScatterPlaceholder").setOption({
    title: { text: `价格区间与销量关系（${latestPeriod || "无数据"}）`, textStyle: { color: "#dbe6ff" } },
    tooltip: {
      formatter: (p) => {
        const raw = p?.data?.raw;
        if (!raw) return "数据异常";
        return `${raw.model}（${raw.brand}）<br/>价格: ${raw.price_avg}万<br/>分档: ${raw.price_band}<br/>销量: ${fmtNum(raw.sales)}<br/>级别: ${raw.segment}`;
      },
    },
    xAxis: { type: "category", data: PRICE_BANDS, axisLabel: { color: "#9fb0d1", interval: 0, rotate: 12 } },
    yAxis: { type: "value", axisLabel: { color: "#9fb0d1" } },
    series: [{
      type: "scatter",
      symbolSize: (val, params) => {
        const sales = params?.data?.raw?.sales ?? (Array.isArray(val) ? val[1] : 0);
        const n = Number(sales);
        return Math.max(8, Math.sqrt(Number.isFinite(n) ? n : 0) / 3);
      },
      data: latestModelPoints.map((r) => ({
        value: [priceBandIndex[r.price_band] != null ? PRICE_BANDS[priceBandIndex[r.price_band]] : "未知", r.sales],
        raw: r,
      })),
      itemStyle: {
        color: (p) => {
          const seg = p.data.raw.segment;
          if (seg === "轿车") return "#79d2ff";
          if (seg === "跑车") return "#ff8b8b";
          if (seg === "SUV") return "#7cffb2";
          return "#b7becf";
        },
      },
    }],
    graphic: [{
      type: "text",
      left: "center",
      top: 8,
      style: {
        text: `轿车/跑车/SUV 已匹配 ${mappingStatus.mapped_models} 条（自动识别 ${mappingStatus.auto_inferred_models} 条），待分类 ${mappingStatus.unmapped_models} 条（映射文件：data/model_segment_mapping.csv）`,
        fill: "#ffd899",
        fontSize: 12,
      },
    }],
  });

  initChart("nevPenetration").setOption({
    title: { text: "新能源渗透率走势", textStyle: { color: "#dbe6ff" } },
    tooltip: { trigger: "axis" },
    xAxis: { type: "category", data: [...new Set(data.nev_penetration.map(d => `${d.year}-${String(d.month).padStart(2, "0")}`))], axisLabel: { color: "#9fb0d1" } },
    yAxis: { type: "value", axisLabel: { formatter: (v) => `${(v * 100).toFixed(0)}%`, color: "#9fb0d1" } },
    series: [{
      name: "新能源阵营",
      type: "line",
      areaStyle: {},
      data: data.nev_penetration.filter(d => d.group === "新能源阵营").map(d => d.share),
      smooth: true,
    }],
  });

  initChart("electrificationCompare").setOption({
    title: { text: "传统车企电动化转型对比（阵营份额）", textStyle: { color: "#dbe6ff" } },
    tooltip: { trigger: "axis" },
    xAxis: { type: "category", data: [...new Set(data.nev_penetration.map(d => `${d.year}-${String(d.month).padStart(2, "0")}`))], axisLabel: { color: "#9fb0d1" } },
    yAxis: { type: "value", axisLabel: { formatter: (v) => `${(v * 100).toFixed(0)}%`, color: "#9fb0d1" } },
    series: ["新能源阵营", "非新能源阵营"].map((g) => ({
      name: g,
      type: "line",
      stack: "ev",
      areaStyle: {},
      data: data.nev_penetration.filter(d => d.group === g).map(d => d.share),
      smooth: true,
    })),
  });

  window.addEventListener("resize", () => {
    [
      "marketArea", "marketBar", "marketYoy", "marketMom", "sharePie",
      "pairCompare", "factionCompare", "newVsTraditional", "matrixBubble",
      "priceScatterPlaceholder", "nevPenetration", "electrificationCompare",
    ].forEach((id) => echarts.getInstanceByDom(document.getElementById(id))?.resize());
  });
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error(e);
  document.body.insertAdjacentHTML("afterbegin", `<pre style="color:#ff8b8b">数据加载失败：${e}</pre>`);
});
