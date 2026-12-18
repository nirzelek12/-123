// FotMob proxy for the site. FotMob's public API now needs a signed header, but
// the match pages are plain HTML, so the details are read from there.
// A match can also be found by date only, which is how matches saved in Hebrew
// still get their lineups, timeline and player ratings.

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";
const REAL_MADRID = 8633;
const FIXTURES_URL = "https://www.fotmob.com/teams/" + REAL_MADRID + "/fixtures/real-madrid";
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

async function getHtml(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml", "Accept-Language": "en-US,en;q=0.9" },
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) return null;
  return res.text();
}

function pageProps(text) {
  const found = text && text.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!found) return null;
  try {
    return JSON.parse(found[1]).props.pageProps;
  } catch (error) {
    return null;
  }
}

// Same shape the site already expects: header + content.lineup / playerStats / events.
function detailsFor(props) {
  if (!props || !props.header || !props.header.teams) return null;
  const content = props.content || {};
  return {
    header: props.header,
    content: {
      lineup: content.lineup || null,
      playerStats: content.playerStats || null,
      matchFacts: { events: (content.matchFacts && content.matchFacts.events) || null },
    },
  };
}

async function matchById(id) {
  return detailsFor(pageProps(await getHtml("https://www.fotmob.com/match/" + id)));
}

function nameFromSlug(slug) {
  return String(slug || "")
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

// The fixtures page lists the whole season; every match is an anchor that carries
// its id and a date label ("Sat, Nov 28", "today", "Jan 3, 2027"). Only the date
// matters here, so a match saved in Hebrew is found just the same.
async function fixtureOn(dateIso) {
  const text = await getHtml(FIXTURES_URL);
  if (!text) return null;
  const parts = dateIso.split("-");
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  const now = new Date();
  const todayUtc = now.toISOString().slice(0, 10);
  const todayLocal = now.toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" });
  const anchor = /<a[^>]*href="\/matches\/([^"#]+)#(\d{6,9})"[^>]*>([\s\S]*?)<\/a>/g;
  for (const match of text.matchAll(anchor)) {
    const label = /StartDate[^>]*>([^<]+)</.exec(match[3]);
    if (!label) continue;
    const value = label[1].trim().toLowerCase();
    if (value === "yesterday") {
      const back = new Date(now.getTime() - 86400000);
      if (dateIso === back.toISOString().slice(0, 10) || dateIso === back.toLocaleDateString("en-CA", { timeZone: "Asia/Jerusalem" })) return { id: match[2], slug: match[1] };
      continue;
    }
    if (value === "today") {
      if (dateIso === todayUtc || dateIso === todayLocal) return { id: match[2], slug: match[1] };
      continue;
    }
    const parsed = value.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})/);
    if (!parsed) continue;
    if (MONTHS[parsed[1]] === month && Number(parsed[2]) === day) return { id: match[2], slug: match[1] };
  }
  return null;
}

module.exports = async function handler(req, res) {
  const query = req.query || {};
  try {
    if (typeof query.matchId === "string" && /^\d{1,10}$/.test(query.matchId)) {
      const payload = await matchById(query.matchId);
      if (!payload) return res.status(404).json({ error: "Match data unavailable" });
      const finished = payload.header.status && payload.header.status.finished;
      res.setHeader("Cache-Control", finished ? "public, s-maxage=1800" : "public, s-maxage=15");
      return res.status(200).json(payload);
    }
    if (typeof query.date === "string" && /^\d{8}$/.test(query.date)) {
      const iso = query.date.slice(0, 4) + "-" + query.date.slice(4, 6) + "-" + query.date.slice(6, 8);
      const hit = await fixtureOn(iso);
      if (!hit) return res.status(200).json({ matches: [] });
      const payload = await matchById(hit.id);
      const slugParts = hit.slug.split("-vs-");
      const teams = payload && payload.header.teams && payload.header.teams.length === 2
        ? payload.header.teams
        : [
            { id: REAL_MADRID, name: nameFromSlug(slugParts[0]) },
            { id: null, name: nameFromSlug(slugParts[1] || "") },
          ];
      res.setHeader("Cache-Control", "public, s-maxage=15");
      return res.status(200).json(Object.assign({ matches: [{ id: hit.id, home: teams[0], away: teams[1], date: iso }] }, payload || {}));
    }
    return res.status(400).json({ error: "Pass a match ID or a date (YYYYMMDD)" });
  } catch (error) {
    return res.status(502).json({ error: "Match data unavailable" });
  }
};
