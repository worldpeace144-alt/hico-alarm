const CLICK108_IDX = {
  aries: 0, taurus: 1, gemini: 2, cancer: 3, leo: 4, virgo: 5,
  libra: 6, scorpio: 7, sagittarius: 8, capricorn: 9, aquarius: 10, pisces: 11,
};

function decodeHtml(str) {
  return str
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function stripTags(html) {
  return decodeHtml(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function parseClick108(html) {
  const mBox = html.match(/<div[^>]*class=["'][^"']*TODAY_CONTENT[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  const sectionHtml = mBox ? mBox[1] : html;
  const plain = stripTags(sectionHtml);

  // 抓取「整體運勢」評語段落
  let overallText = "";
  const mP = sectionHtml.match(/整體運勢[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i);
  if (mP && mP[1]) {
    overallText = stripTags(mP[1]);
  }
  if (!overallText) {
    const mFallback = plain.match(/整體運勢[^：:]{0,16}[：:]\s*([\s\S]*?)(?=愛情運勢|事業運勢|工作運勢|財運運勢|$)/);
    if (mFallback && mFallback[1]) overallText = mFallback[1].trim();
  }

  // 解析星等：1 顆實心星 ★ = 20 分
  const countStars = (labelRe) => {
    const re = new RegExp("(?:" + labelRe + ")[^★☆]{0,16}([★☆]{5})");
    const m = plain.match(re);
    if (!m) return null;
    return (m[1].match(/★/g) || []).length;
  };

  const overallStars = countStars("整體運勢");
  const loveStars = countStars("愛情運勢");
  const workStars = countStars("事業運勢|工作運勢");
  const moneyStars = countStars("財運運勢");

  return {
    text: overallText,
    overall: overallStars,
    love: loveStars !== null ? loveStars * 20 : null,
    work: workStars !== null ? workStars * 20 : null,
    money: moneyStars !== null ? moneyStars * 20 : null,
  };
}

exports.handler = async (event) => {
  const qs = event.queryStringParameters || {};
  const sign = String(qs.sign || "libra").toLowerCase();
  const period = String(qs.period || "today").toLowerCase();
  const dateParam = String(qs.date || "");
  const iAstro = CLICK108_IDX[sign];

  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "public, max-age=1800",
  };

  if (iAstro === undefined) {
    return { statusCode: 400, headers, body: JSON.stringify({ ok: false, error: "invalid sign" }) };
  }

  // 預設使用台灣日期 (UTC+8)
  const twNow = new Date(Date.now() + 8 * 3600 * 1000);
  if (period === "tomorrow") twNow.setUTCDate(twNow.getUTCDate() + 1);
  const fallbackDate = `${twNow.getUTCFullYear()}-${String(twNow.getUTCMonth() + 1).padStart(2, "0")}-${String(twNow.getUTCDate()).padStart(2, "0")}`;
  const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : fallbackDate;

  const page = period === "week"
    ? `weekly_${iAstro}.php`
    : period === "month"
      ? `monthly_${iAstro}.php`
      : `daily_${iAstro}.php`;

  const sourceUrl = `https://astro.click108.com.tw/${page}?iAcDay=${dateStr}&iAstro=${iAstro}`;

  try {
    const res = await fetch(sourceUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
        "Accept-Language": "zh-TW,zh;q=0.9",
      },
    });
    if (!res.ok) {
      return { statusCode: 502, headers, body: JSON.stringify({ ok: false, status: res.status, sourceUrl }) };
    }
    const html = await res.text();
    const parsed = parseClick108(html);
    if (!parsed.text) {
      return { statusCode: 502, headers, body: JSON.stringify({ ok: false, error: "parse failed", sourceUrl }) };
    }
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ ok: true, date: dateStr, period, sign, sourceUrl, ...parsed }),
    };
  } catch (err) {
    return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: String(err), sourceUrl }) };
  }
};
