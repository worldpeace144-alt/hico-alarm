// Named food businesses near the selected city centre. Uses OSM data, not map links.
const cities = require('./food-cities.json');
const cache = new Map();
const TTL = 6 * 60 * 60 * 1000;
function category(tags, city) {
  const cuisine = (tags.cuisine || '').toLowerCase();
  if (tags.amenity === 'cafe' || tags.shop === 'bakery' || /coffee|sandwich|breakfast|salad/.test(cuisine)) return '輕食';
  if (tags.amenity === 'ice_cream' || tags.amenity === 'fast_food' || /dessert|ice_cream|snack/.test(cuisine)) return '小吃';
  const local = city.startsWith('jp_') ? 'japanese|ramen|sushi|udon|soba' : city.startsWith('kr_') ? 'korean' : /^(us_|ca_)/.test(city) ? 'american|burger|steak' : city.startsWith('eu_') ? 'european|french|italian|german|british|spanish' : /^(mx_|cr_|pa_|co_|pe_|cl_|ar_|br_|uy_|cu_)/.test(city) ? 'mexican|latin_american|brazilian|peruvian|argentinian' : 'taiwanese|chinese|noodle|rice';
  if (cuisine && !new RegExp(local).test(cuisine) && /japanese|korean|italian|french|thai|vietnamese|indian|mexican|chinese|american|pizza|sushi|mediterranean|international/.test(cuisine)) return '異國';
  return '正餐';
}
const norm = s => s.normalize('NFKC').replace(/[\s\p{P}]/gu,'').toLowerCase();
function parseResults(elements, city) {
  const seen = new Set();
  return elements.flatMap(({tags = {}}) => {
    const name = (tags['name:zh-Hant'] || tags['name:zh'] || tags.name || '').trim();
    if (!name || name.length > 100 || /^https?:/i.test(name) || tags.disused === 'yes' || tags.abandoned === 'yes' || tags['disused:amenity'] || tags['closed:amenity']) return [];
    const key = norm(name);
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return [{name, cat: category(tags,city)}];
  });
}
module.exports = async (req,res) => {
  if (req.method && req.method !== 'GET') return res.status(405).json({ok:false});
  const city = String(req.query?.city || '');
  if (!Object.hasOwn(cities,city)) return res.status(400).json({ok:false,error:'unknown city'});
  const old = cache.get(city);
  if (old && Date.now()-old.ts<TTL) return res.status(200).json({ok:true,city,items:old.items});
  const {lat,lon} = cities[city];
  // Limit to 4 km from selected city centre and named restaurants, cafes, snack shops.
  const query = `[out:json][timeout:9];(nwr(around:4000,${lat},${lon})["amenity"~"^(restaurant|fast_food|cafe|ice_cream)$"]["name"];nwr(around:4000,${lat},${lon})["shop"="bakery"]["name"];);out tags 450;`;
  try {
    const response = await fetch('https://overpass-api.de/api/interpreter?data='+encodeURIComponent(query), {signal:AbortSignal.timeout(11000),headers:{'Accept':'application/json','User-Agent':'HicoWeatherFoodPicker/1.0'}});
    if (!response.ok) throw new Error('upstream unavailable');
    const data = await response.json();
    if (!Array.isArray(data.elements) || data.remark) throw new Error('incomplete data');
    const items = parseResults(data.elements,city);
    cache.set(city,{ts:Date.now(),items});
    res.setHeader('Cache-Control','public, s-maxage=21600, stale-while-revalidate=86400');
    return res.status(200).json({ok:true,city,items});
  } catch(e) {
    if (old) return res.status(200).json({ok:true,city,items:old.items});
    return res.status(503).json({ok:false,city,error:'restaurant data temporarily unavailable'});
  }
};
