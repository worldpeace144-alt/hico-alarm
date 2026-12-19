function mapCondToCode(condText) {
  if (!condText) return 1;
  if (/雪/.test(condText)) return 73;
  if (/雷/.test(condText)) return 95;
  if (/大雨|豪雨|陣雨|雨/.test(condText)) return 61;
  if (/陰/.test(condText)) return 3;
  if (/多雲/.test(condText)) return 2;
  if (/晴/.test(condText)) return 0;
  return 1;
}

exports.handler = async (event) => {
  const qs = event.queryStringParameters || {};
  const city = String(qs.city || "taipei").replace(/[^a-z-]/gi, "").toLowerCase();
  const sourceUrl = `https://www.tiandiren.tw/weather?city=${encodeURIComponent(city)}`;

  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "public, max-age=300",
  };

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
    const plain = html
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ");

    const mTemp = plain.match(/現在\s*(-?\d+(?:\.\d+)?)\s*°C/);
    const mFeels = plain.match(/體感\s*(-?\d+(?:\.\d+)?)\s*°C/);
    const mRain = plain.match(/降雨\s*(\d{1,3})\s*%/);
    const mCond = plain.match(/(晴時多雲|多雲時晴|多雲短暫陣雨|陰短暫陣雨|短暫陣雨|雷陣雨|陣雨|大雨|小雨|多雲|陰|晴|雪)/);

    if (!mTemp) {
      return { statusCode: 502, headers, body: JSON.stringify({ ok: false, error: "parse failed", sourceUrl }) };
    }
    const code = mapCondToCode(mCond ? mCond[1] : "");
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        ok: true,
        city,
        temp: Number(mTemp[1]),
        feelsLike: mFeels ? Number(mFeels[1]) : Number(mTemp[1]),
        rh: mRain ? Number(mRain[1]) : 50,
        cond: mCond ? mCond[1] : "",
        code,
        snowfall: code === 73 ? 1 : 0,
        isDay: 1,
        sourceUrl,
      }),
    };
  } catch (err) {
    return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: String(err), sourceUrl }) };
  }
};
