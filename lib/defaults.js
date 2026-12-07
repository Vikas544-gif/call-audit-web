// Shared by server routes and the browser pages.
export const DEFAULT_PARAMS = [
  { label: "INTRODUCTION", max: 5, owner: "TL", q: "Greeting, introduces self and Equentis/company, states purpose of call" },
  { label: "INVESTOR PROFILING/PROBING", max: 15, owner: "TL", q: "Asks about current investments, capital available, experience, risk appetite, occupation, surplus" },
  { label: "RAPPORT BUILDING", max: 15, owner: "TL", q: "Two-way conversation, personalization, listens and responds to the investor, not a monologue" },
  { label: "STRATEGY PITCHING", max: 15, owner: "Trainer", q: "Explains MPO / 5-in-5 / combo strategies correctly with holding periods, returns logic, portfolio construction" },
  { label: "OBJECTIONS ON CALL", max: 15, owner: "TL", q: "Handles doubts, fee questions, losses, comparisons; probes blocked funds and offers alternatives" },
  { label: "MARKET UPDATES/ECONOMY", max: 5, owner: "Trainer", q: "Shares market/economy updates, sector trends, past performance talk" },
  { label: "WEBSITE NAVIGATION", max: 5, owner: "TL", q: "Guides the investor through the website/dashboard live on call" },
  { label: "URGENCY CREATION", max: 5, owner: "TL", q: "Creates genuine urgency (limited period pricing, festive offer, why start now)" },
  { label: "TEMPLATES", max: 5, owner: "TL", q: "Call remarks/templates precise: remarks, where call taken from, content of the call" },
  { label: "STAGE MOVEMENT", max: 15, owner: "TL", q: "Moves investor to next stage: risk profiling, registration, follow-up fixed with date/time, payment steps" },
];

export const DEFAULT_MAND = [
  "Call is recorded for quality and training purpose (within 3 minutes of call start)",
  "When talking about returns on 3 lakhs investment, also talk about returns of 4 lakhs and 5 lakhs in MPO and 5into5",
  "Use CAGR calculator when profiling the investor's investment and returns",
  "Talk about returns in numbers at least 3-4 times on a call",
  "Reconfirm the returns in numbers with the investor again before pitching the fees",
  "Combo pitch needs to be used before pitching the combo strategy",
  "Templates need to be precise: remarks, call taken from (bay phone / mobile), content of the call",
  "Open and use IBEF website",
].join("\n");

// Known client objections catalog (from the master list): the AI matches these by meaning on every call
export const DEFAULT_OBJS = "Fees are high\nGive me some discount\nGive me a demo / trial\nReviews are bad\nIn SBI I have got 50% returns\nCall me back, I am busy (first 1-3 minutes)\nCall me back, I am busy (after a detail call)\nI will think and call you (after a detail call)\nCan I cancel after 6 months\nCan I cancel after 1 year\nI am working and researching at the same time\nCan I cancel your service once I get your stocks\nI don't have funds right now\nI am getting services at a better price\nI can pick my own stocks\nHow does compounding work\nI am 20 years in the market\nWill I get a refund\nI need a refund\nI am a fresher / beginner\nWhy do you give 20-25 stocks rather than 10 stocks\nI am into intraday trading\nCan you review my portfolio\nMy broker gives me trades\nGive examples of Structural Growth stocks\nGive examples of Momentum stocks\nGive examples of Special Opportunity stocks\nI invest in penny stocks\nI get free trades from YouTube / Instagram\nCome to the point\nWhat is Rebalancing\nWhen do we Rebalance\nWhy do we Rebalance\nI will pay fees later once I get returns\nWhat is an IPO\nI will not pay fees in advance\nWhat is Primary Market\nWhat is Secondary market\nI have a trust issue\nHow do I trust Research and Ranking\nI need time to think\nI have 5000 to invest\nWhat is Equities\nWhat is Surplus Amount\nWhat is Compounding\n2 factors which make compounding work\nWhat is Dividend\nWhat is Bonus Shares\nWhat is Inflation\nWhat is Rule of 72\nWill speak to my wife / friends / colleague / son / CA\nI cannot trust your company\nDoesn't have funds to invest\nWill compare with other services and then think\nI have made better returns\nI want RnR annual returns documents\nI am in loss for the past 5 years\nI get stocks from CNBC\nI need 20% in stocks on a daily basis\nI trust my financial advisor\nI invest in PMS services\nI do my own research\nI already have a broker\nI have invested in other asset classes\nI have subscribed to other services\nCan I speak to some other investors who have your portfolio\nWhy should I join Research and Ranking\nGive me a guarantee\nAre you giving guaranteed / assured returns\nFees will be recovered\nWill fees remain the same\nI want profit sharing basis\nI will not give my PAN card\nI have got good profits\nReview on Quora is not good\nAgar loss ho jayega to\nyeh to hume pata hai - Bajaj Finance HDFC kya de rahe ho\nI am investing in mutual funds / MFs\nI am trading in futures and options\nI invest in celebrity stocks\nInvestor wants to check the details himself and research on his own\nCan't trust unless he sees the output on his portfolio\nTrust issue to hold stocks for long term\nIf it is low risk then also you get the same returns\nComparatively wants to check RnR returns\nI have 5000 to invest only\nI am looking at my own portfolio\nI am trading on a daily basis\nI will not invest now because the market is down / at all time high\nI will not invest because of war\nWhat are fundamental flaws\nWhat is sentimental fall\nWhat if there is a market crash\nHow long do I have to pay for your service\nRisk to invest in equity\nMarket fear\nMarket volatile\nRecession is coming\nI will invest when the market is down / on a dip\nElections\nAdani Hindenburg issue\nFIIs are withdrawing their amount\nWhat if I do not get returns in a year and the market falls down\nWhat if I do not get returns in a year\nI want to invest in bitcoin / cryptocurrency\nI want to invest in the short term\nI am paying before getting the returns";

// Owner table version. When it is raised, every saved parameter list gets the new owners ONCE (the server does it).
export const OWNERS_V = 2;
export const DEFAULT_OWNERS = {
  "INTRODUCTION": "TL", "INVESTOR PROFILING/PROBING": "TL", "RAPPORT BUILDING": "TL", "STRATEGY PITCHING": "Trainer",
  "OBJECTIONS ON CALL": "TL", "OBJECTIONS": "TL", "MARKET UPDATES/ECONOMY": "Trainer", "WEBSITE NAVIGATION": "TL",
  "URGENCY CREATION": "TL", "TEMPLATES": "TL", "STAGE MOVEMENT": "TL",
};
export const applyOwners = (params) => (params || []).map((p) => { const o = DEFAULT_OWNERS[String(p.label || "").trim().toUpperCase()]; return o ? { ...p, owner: o } : p; });

export const TENURES = ["0-3 Month", "3-6 Month", "More than 6 Month"];
export const STRATS = ["No Strategy", "5 in 5", "Combo", "MPO"];
export const STATUSES = ["Follow-up", "Interested", "Not Interested", "Not Connected"];
export const CTYPES = ["New Lead", "Work to Non Work"];
export const SRCS = ["Mobile", "Equeconnect"];

export const CENTERS = ["Thane", "Malad", "Navi Mumbai", "Pune"];

// auto: send mails after each audit | weakPct: a parameter below this % is "weak"
// keepDays: how long a call recording is kept so the call can be played later (0 = delete right after the script is made)
// ackMode: off | draft (QA gets a ready draft) | auto (agent gets the mail by itself)
// calib: shift in % of each parameter's weightage (+ lenient, - stricter)
// delay rule: if the agent starts speaking more than delaySec seconds after the customer picked up,
// delayPct % of the delayParam (opening) weightage is taken off
export const MCFG = { auto: true, trainer: "", cc: "", weakPct: 60, passPct: 70, ackMode: "draft", qa: "", calib: 0, mand: DEFAULT_MAND, objs: DEFAULT_OBJS, ownersV: OWNERS_V, delayOn: true, delaySec: 10, delayPct: 40, delayParam: "INTRODUCTION", keepDays: 90 };

export const ownerOf = (params, label) => ((params || []).find((p) => p.label === label) || {}).owner === "Trainer" ? "Trainer" : "TL";

export function weakParams(a, params, weakPct) {
  const lim = Number(weakPct == null ? 60 : weakPct);
  return Object.entries((a && a.sc) || {})
    .filter(([, v]) => v && v.max && (v.s / v.max) * 100 < lim)
    .map(([label, v]) => ({ label, s: v.s, max: v.max, pct: Math.round((v.s / v.max) * 100), owner: ownerOf(params, label) }));
}

// an audit where EVERY parameter is BOD (nothing could be scored): not a 0% / Fail, and kept out of averages
export const bodN = (h) => Object.values((h && h.sc) || {}).filter((x) => x && x.na).length;
export const notScored = (h) => { const v = Object.values((h && h.sc) || {}); return v.length > 0 && v.every((x) => x && x.na); };

export const mandList = (text) => String(text || "").split("\n").map((x) => x.trim()).filter(Boolean);
