import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FLAGS,
  checkListing,
  depositFromText,
  median,
  normalizeText,
  reading,
  rentFromText,
  sampleComparison,
} from "../client/src/features/scam-check/rules";

const ids = (text: string, extra = {}) =>
  checkListing({ text, ...extra }).hits.map((h) => h.id);

test("every flag has a label, a next step and an official https source", () => {
  const seen = new Set<string>();
  for (const f of FLAGS) {
    assert.ok(!seen.has(f.id), `duplicate id ${f.id}`);
    seen.add(f.id);
    assert.ok(f.label && f.why && f.next && f.signs, f.id);
    assert.match(
      f.source.url,
      /^https:\/\/(?:www\.)?(?:canada\.ca|rcmp\.ca|tribunalsontario\.ca|cleo\.on\.ca|antifraudcentre-centreantifraude\.ca|studentsuccess\.mcmaster\.ca|utm\.utoronto\.ca|uwaterloo\.ca)\//,
      f.id,
    );
  }
});

test("zero flags never says safe", () => {
  const r = checkListing({
    text: "Bright room near campus. Viewing on Saturday. Standard Ontario lease.",
  });
  assert.equal(r.hits.length, 0);
  assert.equal(
    r.headline,
    "No red flags found in what you entered. This does not mean the listing is safe.",
  );
  assert.doesNotMatch(r.detail, /\b(?:is safe|verified|legitimate|genuine)\b/i);
});

test("headline counts the flags", () => {
  assert.equal(
    reading([{ weight: "low" }]).headline,
    "1 red flag found. Slow down.",
  );
  assert.equal(
    reading([{ weight: "high" }, { weight: "low" }, { weight: "medium" }])
      .headline,
    "3 red flags found. Slow down.",
  );
});

test("a classic scam message trips several rules", () => {
  const found = ids(
    "Hello, I am currently working overseas on an oil rig so I cannot meet. Many people are interested so please send a holding fee by Western Union today and I will courier you the keys. No lease needed.",
  );
  for (const id of [
    "untraceable_payment",
    "pay_before_viewing",
    "landlord_abroad",
    "keys_by_mail",
    "pressure_urgency",
    "no_written_lease",
  ])
    assert.ok(found.includes(id), `expected ${id} in ${found.join(", ")}`);
});

test("high flags are listed first", () => {
  const r = checkListing({
    text: "Text me on WhatsApp. Pay with a gift card.",
  });
  assert.deepEqual(
    r.hits.map((h) => h.id),
    ["untraceable_payment", "off_platform"],
  );
});

test("payment keywords: gift cards, crypto, wire, MoneyGram", () => {
  for (const text of [
    "Pay with Apple gift cards",
    "Send USDT to this wallet",
    "Wire transfer only",
    "Use MoneyGram please",
    "cash only",
  ])
    assert.ok(ids(text).includes("untraceable_payment"), text);
  assert.ok(
    !ids("Wired internet and heat included").includes("untraceable_payment"),
  );
});

test("structured answers: e-Transfer before viewing and deposit timing", () => {
  assert.ok(
    ids("", { payment: "etransfer", depositTiming: "before-viewing" }).includes(
      "pay_before_viewing",
    ),
  );
  assert.ok(
    ids("", { payment: "etransfer", viewing: "none" }).includes(
      "pay_before_viewing",
    ),
  );
  assert.ok(
    !ids("", {
      payment: "etransfer",
      viewing: "in-person",
      depositTiming: "at-lease",
    }).includes("pay_before_viewing"),
  );
  assert.ok(ids("", { viewing: "recorded" }).includes("no_live_viewing"));
  assert.ok(
    ids("", { landlordLocation: "abroad" }).includes("landlord_abroad"),
  );
  assert.ok(
    ids("", { depositTiming: "before-lease" }).includes("no_written_lease"),
  );
  assert.ok(ids("", { payment: "crypto" }).includes("untraceable_payment"));
});

test("negated phrases do not count", () => {
  assert.ok(
    !ids("There is no holding fee. Never pay before the viewing.").includes(
      "pay_before_viewing",
    ),
  );
  assert.ok(!ids("We do not need a damage deposit").includes("damage_deposit"));
});

test("SIN is matched as a word in capitals only", () => {
  assert.ok(
    ids("Send your SIN and passport copy first").includes(
      "personal_info_early",
    ),
  );
  assert.ok(!ids("Single room, a sin to miss").includes("personal_info_early"));
});

test("Ontario deposit rules", () => {
  assert.ok(ids("We need 3 months deposit").includes("deposit_over_limit"));
  assert.ok(
    ids("International students must prepay the full year").includes(
      "deposit_over_limit",
    ),
  );
  assert.ok(
    ids("", { rent: 1000, deposit: 2500 }).includes("deposit_over_limit"),
  );
  assert.ok(
    !ids("", { rent: 1000, deposit: 1000 }).includes("deposit_over_limit"),
  );
  assert.ok(
    ids("A $500 damage deposit is required").includes("damage_deposit"),
  );
  assert.ok(ids("Key deposit $400").includes("key_deposit_high"));
  assert.ok(
    !ids("Key deposit $50, refunded when you return it").includes(
      "key_deposit_high",
    ),
  );
  assert.ok(
    ids("You must provide 12 post-dated cheques").includes(
      "postdated_cheques_required",
    ),
  );
});

test("other text rules", () => {
  assert.ok(
    ids("I sent too much, please refund the difference").includes(
      "overpayment_refund",
    ),
  );
  assert.ok(
    ids(
      "Photos are for reference only. Address will be sent after deposit.",
    ).includes("photo_or_address_mismatch"),
  );
  assert.ok(
    ids("No credit check needed, just send the deposit").includes(
      "no_screening",
    ),
  );
  assert.ok(
    ids("Please send it to my brother's account").includes("name_mismatch"),
  );
  assert.ok(
    ids("IRCC notice: your study permit is at risk, pay the fee now").includes(
      "official_impersonation",
    ),
  );
  assert.ok(
    !ids("Close to the IRCC office downtown").includes(
      "official_impersonation",
    ),
  );
  assert.ok(
    ids("That unit is already rented but another unit is available").includes(
      "changing_story",
    ),
  );
  assert.ok(ids("I am a missionary").includes("landlord_abroad"));
  assert.ok(
    !ids("Navy blue sofa, great for students from abroad").includes(
      "landlord_abroad",
    ),
  );
});

test("median helper", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([1000, 1200]), 1100);
  assert.equal(median([]), undefined);
});

test("sample comparison uses city and room type, and says it is a sample", () => {
  const c = sampleComparison("hamilton", "Private room");
  assert.ok(c);
  assert.equal(c.basis, "sample");
  assert.equal(c.city, "Hamilton");
  assert.equal(c.roomType, "Private room");
  assert.equal(c.median, 950);
  assert.equal(sampleComparison("Vancouver", "Studio"), undefined);
  // Unknown room type falls back to the whole city.
  assert.equal(sampleComparison("Hamilton", "Castle")?.roomType, undefined);
});

test("rent far below the comparison is flagged with a plain explanation", () => {
  const r = checkListing({
    rent: 500,
    city: "Toronto",
    roomType: "Private room",
  });
  const hit = r.hits.find((h) => h.id === "below_market_rent");
  assert.ok(hit);
  assert.match(hit.evidence[0] ?? "", /RabbitNest sample listings for Toronto/);
  assert.ok(
    !checkListing({ rent: 1200, city: "Toronto", roomType: "Private room" })
      .hits.length,
  );
  // The student's own number wins over the sample.
  const own = checkListing({
    rent: 1200,
    city: "Toronto",
    roomType: "Private room",
    compareRent: 2000,
  });
  assert.equal(own.comparison?.basis, "own");
  assert.match(own.hits[0]?.evidence[0] ?? "", /\$2,000 you entered/);
});

test("plain wordings of pay-before-viewing are caught", () => {
  const cases: [string, string[]][] = [
    [
      "Pay first month rent now, then I will show you the room next week.",
      ["pay_before_viewing", "pressure_urgency"],
    ],
    [
      "Please send the deposit today to hold it.",
      ["pay_before_viewing", "pressure_urgency"],
    ],
    [
      "There is no lease, I don't do contracts. Send $800 by e-transfer.",
      ["no_written_lease"],
    ],
    [
      "pls send e transfer 500 to hold room, i show u after, keys mail to u",
      ["pay_before_viewing", "keys_by_mail"],
    ],
  ];
  for (const [text, expected] of cases) {
    const found = ids(text);
    for (const id of expected)
      assert.ok(
        found.includes(id),
        `expected ${id} for "${text}", got ${found.join(", ")}`,
      );
  }
});

test("a negated first mention does not hide a later real one", () => {
  assert.ok(
    ids(
      "No holding fee now. Later a holding fee of $200 is required.",
    ).includes("pay_before_viewing"),
  );
  assert.ok(!ids("There is no holding fee.").includes("pay_before_viewing"));
});

test("hold wording without a money ask is not flagged", () => {
  assert.ok(
    !ids("I can hold the room for you until the viewing on Saturday.").includes(
      "pay_before_viewing",
    ),
  );
});

// ---------- Wider rules (26 November 2026) ----------

const run = (text: string, extra = {}) => checkListing({ text, ...extra });

test("deposit or fee near hold/reserve/secure plus viewing/slot/showing", () => {
  assert.ok(
    ids(
      "Send a $200 deposit to reserve your viewing slot this weekend.",
    ).includes("pay_before_viewing"),
  );
  assert.ok(
    ids("E-transfer the fee and I will secure a showing for you.").includes(
      "pay_before_viewing",
    ),
  );
  // Too far apart (more than about 12 words) does not count.
  assert.ok(
    !ids(
      "The deposit is due when we sign the lease in person after you have seen the room and met me and viewings run every Saturday so I can hold a slot.",
    ).includes("pay_before_viewing"),
  );
});

test("disguised spellings are read: 0 for o, W.U., b4, thru, dotted letters", () => {
  const a = ids("Send the dep0sit by W.U. b4 the viewing");
  assert.ok(a.includes("untraceable_payment"), a.join(", "));
  assert.ok(a.includes("pay_before_viewing"), a.join(", "));
  assert.ok(
    ids("pls send d.e.p.o.s.i.t to h0ld the r00m").includes(
      "pay_before_viewing",
    ),
  );
  assert.ok(ids("Pay thru Western-Union only").includes("untraceable_payment"));
  assert.ok(
    ids("I need your S1N and pa$$port copy").includes("personal_info_early"),
  );
  assert.ok(ids("Pay with g*i*f*t c_a_r_d_s").includes("untraceable_payment"));
});

test("normalising leaves prices, times and ordinals alone", () => {
  const n = normalizeText(
    "Rent $1000, viewing at 10am on the 3rd, 1 month deposit",
  );
  assert.equal(
    n.text,
    "Rent $1000, viewing at 10am on the 3rd, 1 month deposit",
  );
  // Every character maps back into the original text.
  const raw = "Gửi W.U. b4 thứ Hai";
  const m = normalizeText(raw);
  assert.equal(m.text, "Gui western union before thu Hai");
  assert.equal(raw.slice(m.starts[4], m.ends[16]), "W.U.");
});

test("a negation within 4 tokens downgrades a trigger to worth checking", () => {
  const r = run("No deposit needed to reserve a viewing slot.");
  assert.ok(!r.hits.some((h) => h.id === "pay_before_viewing"));
  assert.ok(r.worthChecking.some((h) => h.id === "pay_before_viewing"));
  const s = run("I don't need a holding fee from you.");
  assert.equal(s.hits.length, 0);
  assert.deepEqual(
    s.worthChecking.map((h) => h.id),
    ["pay_before_viewing"],
  );
  // "but" ends the negation's reach.
  assert.ok(
    ids("I cannot meet you, but my agent will courier you the keys").includes(
      "keys_by_mail",
    ),
  );
});

test("Vietnamese phrases with accents map to the same rules", () => {
  const found = ids(
    "Chào em, phòng còn trống. Anh đang ở nước ngoài nên không xem được phòng. Em chuyển cọc trước 500$ để giữ phòng nhé, nhiều người hỏi lắm.",
  );
  for (const id of [
    "landlord_abroad",
    "no_live_viewing",
    "pay_before_viewing",
    "pressure_urgency",
  ])
    assert.ok(found.includes(id), `expected ${id} in ${found.join(", ")}`);
});

test("Vietnamese typed without accents is read too", () => {
  const found = ids("dat coc truoc qua Western Union, anh gui chia khoa sau");
  for (const id of [
    "pay_before_viewing",
    "untraceable_payment",
    "keys_by_mail",
  ])
    assert.ok(found.includes(id), `${id} in ${found.join(", ")}`);
});

test("Vietnamese passport and urgency, but the English word gap is not urgency", () => {
  const found = ids("Em gửi hộ chiếu cho anh gấp nhé");
  assert.ok(found.includes("personal_info_early"));
  assert.ok(found.includes("pressure_urgency"));
  assert.ok(
    !ids("There is a small gap under the door").includes("pressure_urgency"),
  );
});

test("English payment and document words inside Vietnamese text", () => {
  const found = ids(
    "Em gửi passport và e-transfer deposit trước khi xem phòng nhé",
  );
  assert.ok(found.includes("personal_info_early"), found.join(", "));
  assert.ok(found.includes("pay_before_viewing"), found.join(", "));
  assert.ok(
    ids("Anh chỉ nhận Western Union thôi").includes("untraceable_payment"),
  );
});

test("rent read from the text feeds the below-typical check", () => {
  const r = run("Private room, $500/month, near campus", {
    city: "Toronto",
    roomType: "Private room",
  });
  assert.equal(r.rentFromText, 500);
  const hit = r.hits.find((h) => h.id === "below_market_rent");
  assert.ok(hit);
  assert.match(hit.evidence[0] ?? "", /read from the message/);
  assert.equal(
    run("Phòng đẹp 450$ /tháng", { city: "Toronto" }).rentFromText,
    450,
  );
  assert.ok(
    ids("Phòng đẹp 450$ /tháng", { city: "Toronto" }).includes(
      "below_market_rent",
    ),
  );
  assert.equal(
    run("The rent is 1,150$ and utilities are included").rentFromText,
    1150,
  );
  // An entered rent wins over the text.
  assert.equal(
    run("Room $500/month", { rent: 1200, city: "Toronto" }).hits.length,
    0,
  );
});

test("a deposit greater than one month's rent is flagged with the Ontario rule", () => {
  const r = run("Rent is $900 a month and the deposit is $2,700.");
  const hit = r.hits.find((h) => h.id === "deposit_over_limit");
  assert.ok(hit);
  assert.match(hit.evidence[0] ?? "", /last month’s rent only/);
  assert.ok(
    !ids("Rent $1,000/month, deposit $1,000 for the last month").includes(
      "deposit_over_limit",
    ),
  );
  assert.ok(
    !ids("Rent $900/month. Key deposit $100.").includes("deposit_over_limit"),
  );
  assert.ok(
    ids("Tiền phòng 800$/tháng, cọc 1600$").includes("deposit_over_limit"),
  );
});

test("mostly non-English text with nothing matched never says no red flags", () => {
  for (const text of [
    "这个房间很好，离学校很近，请联系我看房。",
    "Phòng đẹp, gần trường, có máy giặt và bếp riêng, yên tĩnh lắm.",
  ]) {
    const r = run(text);
    assert.equal(r.hits.length, 0, text);
    assert.equal(r.readability, "unread", text);
    assert.match(
      r.headline,
      /^We could not read most of this message\. Check these 6 things yourself\./,
    );
    assert.doesNotMatch(r.headline, /No red flags/);
  }
  assert.equal(
    reading([], "unread").headline,
    "We could not read most of this message. Check these 6 things yourself.",
  );
});

test("English messages stay readable; a matched foreign message is partial", () => {
  assert.equal(
    run("Bright room near campus, viewing on Saturday and a standard lease.")
      .readability,
    "ok",
  );
  assert.equal(
    run("Em chuyển cọc trước để giữ phòng nhé, anh đang ở nước ngoài.")
      .readability,
    "partial",
  );
});

test("matched phrases are marked in the original text", () => {
  const raw = "Send the dep0sit by W.U. b4 the viewing";
  const r = run(raw);
  const pieces = r.marks.map((m) => raw.slice(m.start, m.end));
  assert.ok(
    pieces.some((p) => p.includes("W.U")),
    pieces.join(" | "),
  );
  for (let i = 1; i < r.marks.length; i++)
    assert.ok(r.marks[i]!.start >= r.marks[i - 1]!.end, "marks do not overlap");
  const vi = "Anh đang ở nước ngoài";
  const v = run(vi);
  assert.equal(
    vi.slice(v.marks[0]!.start, v.marks[0]!.end),
    "Anh đang ở nước ngoài",
  );
});

test("negated marks are kind check, real ones strong or warning", () => {
  const r = run("There is no holding fee. Many people are interested.");
  assert.ok(
    r.marks.some((m) => m.kind === "check" && m.id === "pay_before_viewing"),
  );
  assert.ok(
    r.marks.some((m) => m.kind === "warning" && m.id === "pressure_urgency"),
  );
});

test("rent and deposit readers", () => {
  assert.equal(rentFromText("only $950 per month")?.value, 950);
  assert.equal(rentFromText("send $600 holding fee"), undefined);
  assert.equal(depositFromText("deposit of $1,800 please")?.value, 1800);
  assert.equal(depositFromText("key deposit $120"), undefined);
});

test("a negated deposit next to a viewing is not a red flag", () => {
  const r = run(
    "Reserve a viewing slot on Saturday, no deposit until we sign the lease.",
  );
  assert.ok(
    !r.hits.some((h) => h.id === "pay_before_viewing"),
    r.hits.map((h) => h.id).join(", "),
  );
});

test("a terse English ad is not treated as another language", () => {
  const r = run(
    "Bright 2BR condo, Yonge and Eglinton, hardwood floors, ensuite laundry, parking.",
  );
  assert.equal(r.readability, "ok");
  assert.match(r.headline, /^No red flags found/);
  assert.equal(
    run("dat coc truoc di em, phong dep lam, gan truong").readability,
    "partial",
  );
});
