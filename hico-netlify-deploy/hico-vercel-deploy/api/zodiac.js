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

function parseLucky(html) {
  let luckyNum = "";
  let luckyColor = "";
  let luckyTime = "";
  let luckySign = "";

  // 1) 優先抓 .TODAY_LUCKY 區塊內的 <h4>（順序：幸運數字、幸運顏色、開運方位、今日吉時、幸運星座）
  const mLucky = html.match(/<div[^>]*class=["'][^"']*TODAY_LUCKY[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*<\/div>/i)
    || html.match(/<div[^>]*class=["'][^"']*TODAY_LUCKY[^"']*["'][^>]*>([\s\S]{0,2800})/i);
  if (mLucky && mLucky[1]) {
    const h4s = [...mLucky[1].matchAll(/<h4[^>]*>([\s\S]*?)<\/h4>/gi)]
      .map((m) => stripTags(m[1]))
      .filter(Boolean);
    if (h4s.length >= 2) {
      if (/^\d{1,2}$/.test(h4s[0])) luckyNum = h4s[0];
      if (h4s[1] && h4s[1].length <= 10) luckyColor = h4s[1];
    }
    if (h4s.length >= 4 && /\d{1,2}:\d{2}/.test(h4s[3])) {
      luckyTime = h4s[3];
    }
    if (h4s.length >= 5 && /座$/.test(h4s[4])) {
      luckySign = h4s[4];
    }
  }

  // 2) 文字關鍵字備援
  const fullPlain = stripTags(
    html.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "")
  );
  if (!luckyNum) {
    const mN = fullPlain.match(/幸運數字[^0-9]{0,16}(\d{1,2})/);
    if (mN) luckyNum = mN[1];
  }
  if (!luckyColor) {
    const mC = fullPlain.match(/幸運顏?色[：:\s]*([\u4e00-\u9fff]{1,6}(?:色|紫|藍|紅|黃|綠|白|黑|灰|橘|橙|粉|棕|金|銀)?)/);
    if (mC && !/^(數字|方位|星座|吉時)$/.test(mC[1])) luckyColor = mC[1];
  }
  if (!luckyTime) {
    const mT = fullPlain.match(/今日吉時[：:\s]*(\d{1,2}:\d{2}\s*[-~～]\s*\d{1,2}:\d{2}\s*(?:am|pm|AM|PM)?)/);
    if (mT) luckyTime = mT[1].replace(/\s+/g, "");
  }
  if (!luckySign) {
    const mS = fullPlain.match(/幸運星座[：:\s]*([\u4e00-\u9fff]{2,3}座)/);
    if (mS) luckySign = mS[1];
  }

  return { luckyNum, luckyColor, luckyTime, luckySign };
}

function extractPeriodSection(html, period) {
  // 依週期標題切出對應區塊：「今日XX座解析」「本周XX座解析」「本月XX座解析」
  const targetPrefix = period === "week" ? "本[周週]" : period === "month" ? "本月" : "(?:今日|明日)";
  const reHeading = new RegExp(`(${targetPrefix}[\\u4e00-\\u9fff]{2,3}座解析[\\s\\S]*?)(?=(?:今日|明日|本[周週]|本月)[\\u4e00-\\u9fff]{2,3}座解析|</div>\\s*</div>|$)`, "i");
  const mSec = html.match(reHeading);
  if (mSec && mSec[1]) {
    return mSec[1];
  }
  return null;
}

function parseSectionData(sectionHtml, fullHtml) {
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
  const { luckyNum, luckyColor, luckyTime, luckySign } = parseLucky(fullHtml);

  return {
    text: overallText,
    overall: overallStars,
    love: loveStars !== null ? loveStars * 20 : null,
    work: workStars !== null ? workStars * 20 : null,
    money: moneyStars !== null ? moneyStars * 20 : null,
    luckyNum,
    luckyColor,
    luckyTime,
    luckySign,
  };
}

function parseClick108(html, period) {
  // 1) 優先依「今日/本周/本月XX座解析」精準切塊，避免誤抓到今日內容
  const targeted = extractPeriodSection(html, period);
  if (targeted) {
    const parsed = parseSectionData(targeted, html);
    if (parsed.text) return parsed;
  }

  // 2) 若頁面是獨立週/月頁，直接取 .TODAY_CONTENT
  const mBox = html.match(/<div[^>]*class=["'][^"']*TODAY_CONTENT[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  const sectionHtml = mBox ? mBox[1] : html;
  return parseSectionData(sectionHtml, html);
}

async function fetchHtml(url) {
  const response = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
      "Accept-Language": "zh-TW,zh;q=0.9",
    },
  });
  if (!response.ok) return { ok: false, status: response.status, html: "" };
  const html = await response.text();
  return { ok: true, status: response.status, html };
}

module.exports = async (req, res) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, max-age=1800");

  const qs = req.query || {};
  const sign = String(qs.sign || "libra").toLowerCase();
  const period = String(qs.period || "today").toLowerCase();
  const dateParam = String(qs.date || "");
  const iAstro = CLICK108_IDX[sign];

  if (iAstro === undefined) {
    return res.status(400).json({ ok: false, error: "invalid sign" });
  }

  // 預設使用台灣日期 (UTC+8)
  const twNow = new Date(Date.now() + 8 * 3600 * 1000);
  if (period === "tomorrow") twNow.setUTCDate(twNow.getUTCDate() + 1);
  const fallbackDate = `${twNow.getUTCFullYear()}-${String(twNow.getUTCMonth() + 1).padStart(2, "0")}-${String(twNow.getUTCDate()).padStart(2, "0")}`;
  const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : fallbackDate;

  const dailyUrl = `https://astro.click108.com.tw/daily_${iAstro}.php?iAcDay=${dateStr}&iAstro=${iAstro}`;
  const candidateUrls = period === "week"
    ? [
        `https://astro.click108.com.tw/weekly_${iAstro}.php?iAcDay=${dateStr}&iType=1&iAstro=${iAstro}`,
        `https://astro.click108.com.tw/weekly_${iAstro}.php?iAcDay=${dateStr}&iAstro=${iAstro}`,
        dailyUrl,
      ]
    : period === "month"
      ? [
          `https://astro.click108.com.tw/monthly_${iAstro}.php?iAcDay=${dateStr}&iType=2&iAstro=${iAstro}`,
          `https://astro.click108.com.tw/monthly_${iAstro}.php?iAcDay=${dateStr}&iAstro=${iAstro}`,
          dailyUrl,
        ]
      : [dailyUrl];

  let lastStatus = 502;
  let lastUrl = candidateUrls[0];

  try {
    for (const url of candidateUrls) {
      lastUrl = url;
      const result = await fetchHtml(url);
      if (!result.ok) {
        lastStatus = result.status;
        continue;
      }
      // 對於 week / month：如果抓取的頁面只包含「今日XX座解析」而沒有「本周/本月」，繼續試下一個網址
      if (period === "week" || period === "month") {
        const targeted = extractPeriodSection(result.html, period);
        if (targeted) {
          const parsed = parseSectionData(targeted, result.html);
          if (parsed.text) {
            return res.status(200).json({ ok: true, date: dateStr, period, sign, sourceUrl: url, ...parsed });
          }
        }
        // 如果是 dailyUrl 仍沒找到 week/month 區塊，不要誤回傳今日內容
        if (url === dailyUrl) continue;
        // 獨立 weekly_/monthly_ 頁本身若無標題前綴，再以 .TODAY_CONTENT 解析，且排除與今日重複的標籤
        const mHasTodayTitle = /今日[\u4e00-\u9fff]{2,3}座解析/i.test(result.html);
        if (!mHasTodayTitle) {
          const parsed = parseClick108(result.html, period);
          if (parsed.text) {
            return res.status(200).json({ ok: true, date: dateStr, period, sign, sourceUrl: url, ...parsed });
          }
        }
      } else {
        const parsed = parseClick108(result.html, period);
        if (parsed.text) {
          return res.status(200).json({ ok: true, date: dateStr, period, sign, sourceUrl: url, ...parsed });
        }
      }
    }
    return res.status(502).json({ ok: false, status: lastStatus, error: `no matching ${period} section`, sourceUrl: lastUrl });
  } catch (err) {
    return res.status(500).json({ ok: false, error: String(err), sourceUrl: lastUrl });
  }
};
