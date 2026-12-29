#!/usr/bin/env python3
"""Read-only lock check for every asset the hero scene uses. Writes lock_check.json."""
import hashlib, json, os, sys
from paths import BRAIN as B, REPORT, REPO
S = "scenes/home-office.desk.coding.dusk.clear"
CP = f"{S}/m2/variants/char_painted"
def sha(p):
    h = hashlib.sha256()
    with open(os.path.join(B, p), "rb") as f:
        for c in iter(lambda: f.read(1 << 20), b""): h.update(c)
    return h.hexdigest()
out = {"checked_at": __import__("datetime").datetime.now().astimezone().isoformat(), "lists": {}, "locks": {}, "deps": {}}
lists = {}
for n in (26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36):
    p = f"tools/locks_now{n}.sha"
    if os.path.exists(os.path.join(B, p)):
        lists[n] = dict(reversed(l.strip().split("|", 1)) for l in open(os.path.join(B, p)) if "|" in l)
        out["lists"][p] = {"entries": len(lists[n]), "sha256": sha(p)}
latest = lists[max(lists)]
S1B = f"{CP}/LOCK_PAINTED_CHAR_ACTION_S1B_BOUNCE_STRONG_V3.json"
T2 = f"{CP}/LOCK_PAINTED_CHAR_ACTION_T2_DOZE_V3.json"
S5 = f"{CP}/LOCK_PAINTED_CHAR_ACTION_S5_PHONE_CHECK_V45_OPTION_C.json"
wanted = [f"{CP}/LOCK_PAINTED_CHAR_STILL_POLISH_V5.json", f"{CP}/LOCK_PAINTED_CHAR_TYPING_LOOP_V5_1.json",
          f"{CP}/LOCK_PAINTED_CHAR_ACTION_E2_NOD_V3.json", f"{S}/m2/variants/room_v12/LOCK_ROOM_M2_V12.json",
          f"{S}/m2/variants/d4_armrest/LOCK_D4.json",
          # Shipped by the locked v5_2 install (Ari t1003s5480 / t1005s5485, locks_now28):
          f"{CP}/LOCK_PAINTED_CHAR_TYPING_LOOP_V5_2.json", f"{CP}/LOCK_PAINTED_CHAR_ACTION_E2_NOD_V4.json",
          f"{S}/m2/variants/walls_top_m2/LOCK_POSTER_M2_V3_R2.json",
          # S1a glance-up v2 for poster hover (Ari t1014s5523, locks_now29):
          f"{CP}/LOCK_PAINTED_CHAR_ACTION_S1A_GLANCE_UP_V2.json",
          # T6 speaker groove v3 for speakers hover (Ari t1029s5606, locks_now30):
          f"{CP}/LOCK_PAINTED_CHAR_ACTION_T6_SPEAKER_GROOVE_V3.json",
          # Same T6 v3 lock under its current name (rename only, t1043s5696, locks_now31):
          f"{CP}/LOCK_PAINTED_CHAR_ACTION_T6_HEADPHONES_GROOVE_V3.json",
          # S1b bounce v3 and T2 doze v3 (Ari t1066s5979 "Lock both the bounce and the doze as they are", locks_now34):
          S1B, T2,
          # S5 phone check v45 = Option C (Ari t1109u "Option C is locked", locks_now35):
          S5]
HOVERS = f"{S}/LOCK_HOTSPOT_HOVERS_DESKTOP_V1.json"
# Seven approved desktop hovers (X-Wing v5 Ari t1161u; the other six Ari t1172u, locks_now36):
wanted.append(HOVERS)
SPK = f"{CP}/LOCK_PAINTED_CHAR_ACTION_T6_SPEAKER_GROOVE_V3.json"
HPH = f"{CP}/LOCK_PAINTED_CHAR_ACTION_T6_HEADPHONES_GROOVE_V3.json"
mism = []
# Exact authority pins for this install; don't silently accept a rewritten list.
pins = {
    "tools/locks_now36.sha": "2d662ee3dfac748bd38427b3006579fb60f58517c1f0d0e7ffd8a3cd5e809e75",
    HOVERS: "c9fead1002e886ad7e8c777c8a5a8c0522d46edf33e6c5ddee55ee456d8f85d9",
    "tools/locks_now28.sha": "7c51a34fd9a085f9ed904f5dcbc3acfdab01690d5b35330a8322a3b834ba3927",
    "tools/locks_now29.sha": "d57a83dd7b325e9e6f951afb73f0eaa3ca33721e4b8cb68e4d2ee7975d15020a",
    "tools/locks_now30.sha": "2c2bd246f676ce4cb88f00b75ab77500aaa8b1aaef8dc6eeb3c5f9e8fcee1070",
    "tools/locks_now31.sha": "0f94ad6a7fa4902da0e3ce43801627d194815b722b2d98822858d4e846aaf25e",
    "tools/locks_now32.sha": "6ad847bad933e45659ae4ea3d85dfa1d3fb16b94bb8c0b300002811fbc10f583",
    "tools/locks_now33.sha": "f2afba54bc4430133f460f449dbd94275f22b432ad2a4f6449ee2aa8a6fbde28",
    "tools/locks_now34.sha": "c629bee0ed05b7f8f93b280b021cc0fd7f2f45e5c0459bf90e9b4356d7e6e830",
    "tools/locks_now35.sha": "3d13d90cbbb7b487da364c7186ca96c8be229730b4fa75ebcd3fc2263fdb135f",
    S5: "d6a29a926201560434b68bf46cddf3098447766c5f75f851df53261e3c216896",
    S1B: "428bbb13f3c3fba7966d6ec3b1ddd66e4b5f07a041677752fd5fdbe874366c4c",
    T2: "cdf726291029a828d4470762d6a32794ab4dbb469a0f5905ef077a776780a319",
    "tools/locks_now31.superseded": "ace0deda5e097f06b9dd1b8f8784d537fec9b90672811f99e464358de5a82d3f",
    f"{CP}/LOCK_PAINTED_CHAR_ACTION_T6_HEADPHONES_GROOVE_V3.json": "2b9fe39264043bca3f975c652118f7b1f28d3090c4b33de0ac780774e0d30e69",
    f"{CP}/LOCK_PAINTED_CHAR_ACTION_T6_SPEAKER_GROOVE_V3.json": "129bda2dd2c58afb35151b6a04dba9ac96ed56ed6d280afc0456dbf1673fa709",
    f"{CP}/LOCK_PAINTED_CHAR_ACTION_S1A_GLANCE_UP_V2.json": "6de9b1acea9264c7f62a4c5d46f72c00bd2af177b9b646b0a9a151b185538027",
    f"{CP}/LOCK_PAINTED_CHAR_TYPING_LOOP_V5_2.json": "14563ba506716c358c08cec7e81799844084833088ac7e0fd1c2a5f085b5b712",
    f"{CP}/LOCK_PAINTED_CHAR_ACTION_E2_NOD_V4.json": "08dcd66c76b505ae386532870beabbae7ace72b27c576a88cf7e53a5375727dc",
    f"{S}/m2/variants/walls_top_m2/LOCK_POSTER_M2_V3_R2.json": "0e49dc873737a05818cd0c624f810aa2127664a4f30e7e76b9f0227f5797e5a0",
}
for p, h in pins.items():
    if sha(p) != h: mism.append(f"authority pin {p}")
if len(lists.get(28, {})) != 68: mism.append("locks_now28 must have 68 records")
if len(lists.get(29, {})) != 69: mism.append("locks_now29 must have 69 records")
if len(lists.get(30, {})) != 70: mism.append("locks_now30 must have 70 records")
if len(lists.get(31, {})) != 71: mism.append("locks_now31 must have 71 records")
if len(lists.get(32, {})) != 77: mism.append("locks_now32 must have 77 records")
if len(lists.get(33, {})) != 78: mism.append("locks_now33 must have 78 records")
if len(lists.get(34, {})) != 80: mism.append("locks_now34 must have 80 records")
if len(lists.get(35, {})) != 81: mism.append("locks_now35 must have 81 records")
# locks_now34 = locks_now33 + exactly the S1b bounce v3 and T2 doze v3 records (t1066s5979);
# every earlier entry unchanged and none dropped.
if 33 in lists and 34 in lists:
    extra = {k: v for k, v in lists[34].items() if lists[33].get(k) != v}
    gone = [k for k in lists[33] if k not in lists[34]]
    if sorted(extra) != sorted([S1B, T2]) or gone:
        mism.append(f"locks_now34 must add only the S1b v3 and T2 v3 records to locks_now33 (got {sorted(extra)}, dropped {gone})")
if len(lists.get(36, {})) != 82: mism.append("locks_now36 must have 82 records")
# The actual shipped hover assets of the checkout this script belongs to.
# Shared CSS and TSX/TS code are deliberately not pinned.
hover_asset_pins = {
    "public/hotspots/xwing-cubicle.webp": "81b3dc56b80a6fb0e4a20add5a005be4932b1a8415fee95734ef85287845637f",
    "public/hotspots/xwing-engines.webp": "8586f1c30c1e1db9bf065ac5b0ff25130fd7891d72170de0bb898b3fb0df4faa",
    "public/hotspots/xwing-fx.webp": "59e1f30dbce28f4ad556cc3997c05b61a66cc74b2d3ed71b9f91a6f86aaf12b3",
    "public/hotspots/xwing-mask.webp": "061c28eb645648456a1a8ed989c3e3c4c3f02ce7e7c870e4101675975e1f6733",
    "public/hotspots/xwing-plume.webp": "6a599f2d43da5e022918498f9bf68b041988d55ad5b148318be606ad880048e8",
    "public/hotspots/laptop-rim.webp": "62c1ab6f182cff13c0070d432f8a444670510b3342a12046a066da654b1ec9e7",
    "public/hotspots/laptop-screen-mask.webp": "610fe455083bf921047159c678b15161527c042c33f8411ae78e0ad9ad2781dc",
    "public/hotspots/notebook-afternoon-seq.webp": "c93d7bf84aa4056e3c70388b33ca5ad4a1cd2e2dafbfd48802b1c696d2f52ae4",
    "public/hotspots/notebook-closed-mask.webp": "2eac3ab3ad06b5fd0d5620cf3f335f8b0e92a9f48ef270e3d526cb51d4dd1f53",
    "public/hotspots/notebook-dawn-seq.webp": "155c0ace60a69a5cc91b1cc9c428a2ac3c4d99723e95a852d199e07afe8fef58",
    "public/hotspots/notebook-dusk-seq.webp": "dbc38c76af0c2756c3706df1c357e2817fb8a07fd63fdc121264beb41fccddb2",
    "public/hotspots/notebook-golden-hour-seq.webp": "7d40d59611bf2586c3f6d9950913d65401d8d3df6585a8347bbc2b5a99a72c05",
    "public/hotspots/notebook-morning-seq.webp": "da77f2b340cca48438a30a24e0a684da9c7b132ab72774d82c5187a0f1ecd0d7",
    "public/hotspots/notebook-night-seq.webp": "9c4e421fadeedfe7f11788d45ec34329e6e9578f83e18f7a6685805dd275971c",
    "public/hotspots/notebook-noon-seq.webp": "e9f30233b438745655e9002c3a6c1beefd22536c89828947cb73553f97f8dcca",
    "public/hotspots/notebook-open-mask.webp": "85aff400c12b1f25adb98018b3295a216ff1b24013a7e58fb0df52c05293ae58",
    "public/hotspots/bookshelf-cubbies.webp": "a2d88607e6fb6932a7a4e64585d84943a09397e92878b85338940ea6eda9a02b",
    "public/hotspots/bookshelf-glints.webp": "b23e251f73b834a50737aeb6e9a5a83f508b3f6a69917af18dc5f1644ded2907",
    "public/hotspots/queen-glints.webp": "ada1551e8b2e999d221c871ea33b49157ce57105e9b98dde14fa944b57d324bf",
    "public/hotspots/queen-mask.webp": "d61c9616ebfba76d1044d3a987f5ac0b0708502c987f9f2acab62927e17ee221",
    "public/hotspots/queen-poster.webp": "9a74618d1edfe7ecd315bc77330e82dfdccd182cc95efe7d7661389985522f63",
    "public/hotspots/phone-glints.webp": "163cdfb01a12fb93a4ba16baaf959fb1f7b04bc9a99465e6a66658214fdac210",
    "public/hotspots/phone-mask.webp": "42ebe3faa5a89f5c32e980c01fb19480e85cee3b2624f13de79ae728b8e8ef85",
    "public/hotspots/phone-screen.webp": "e7fba54accc4467062a03a400f8dd609104d9d5da7dd6f6c200a40085cb3d21f",
    "public/hotspots/headphones-glints.webp": "51328b81904dfaa27f842dcfa92e5b15768d8ec0fb8c1f0dcb39ec459ebde996",
    "public/hotspots/headphones-glow.webp": "15e45e9fc45559233ecb6985677ddc035a4a63aef0a285745f0990291b392739",
    "public/hotspots/headphones-mask.webp": "d095bbb0c5210de946df4c233478dedddeaa03c3f93041fc2de87365d2b45db1",
}
def repo_matches(p, expected):
    full_path = os.path.join(REPO, p)
    if not os.path.isfile(full_path): return False
    digest = hashlib.sha256()
    with open(full_path, "rb") as f:
        for c in iter(lambda: f.read(1 << 20), b""): digest.update(c)
    return digest.hexdigest() == expected
for p, expected in hover_asset_pins.items():
    if not repo_matches(p, expected): mism.append(f"hover asset pin {p}")
with open(os.path.join(B, HOVERS)) as f: hover_lock = json.load(f)
if hover_lock.get("files") != hover_asset_pins:
    mism.append("desktop hover lock files differ from hover asset pins")
hover_groups = {}
for name, hover in (hover_lock.get("hovers") or {}).items():
    for p, expected in (hover.get("files") or {}).items():
        if p in hover_groups: mism.append(f"desktop hover asset listed twice: {p}")
        hover_groups[p] = expected
if hover_groups != hover_asset_pins:
    mism.append("desktop hover lock per-hover files differ from hover asset pins")
# locks_now36 = locks_now35 + exactly the seven desktop hovers record (t1161u, t1172u);
# every earlier entry unchanged and none dropped.
if 35 in lists and 36 in lists:
    extra = {k: v for k, v in lists[36].items() if lists[35].get(k) != v}
    gone = [k for k in lists[35] if k not in lists[36]]
    if list(extra) != [HOVERS] or gone:
        mism.append(f"locks_now36 must add only the desktop hovers record to locks_now35 (got {sorted(extra)}, dropped {gone})")
# locks_now35 = locks_now34 + exactly the S5 phone check V45 Option C record (t1109u);
# every earlier entry unchanged and none dropped.
if 34 in lists and 35 in lists:
    extra = {k: v for k, v in lists[35].items() if lists[34].get(k) != v}
    gone = [k for k in lists[34] if k not in lists[35]]
    if list(extra) != [S5] or gone:
        mism.append(f"locks_now35 must add only the S5 phone check V45 Option C record to locks_now34 (got {sorted(extra)}, dropped {gone})")
# locks_now29 = locks_now28 + exactly the S1a V2 record (review_locks_now29 §1).
if 28 in lists and 29 in lists:
    extra = {k: v for k, v in lists[29].items() if lists[28].get(k) != v}
    if list(extra) != [f"{CP}/LOCK_PAINTED_CHAR_ACTION_S1A_GLANCE_UP_V2.json"]:
        mism.append(f"locks_now29 must add only the S1a V2 record to locks_now28 (got {sorted(extra)})")
# locks_now30 = locks_now29 + exactly the T6 v3 record (review_locks_now30 §5).
if 29 in lists and 30 in lists:
    extra = {k: v for k, v in lists[30].items() if lists[29].get(k) != v}
    gone = [k for k in lists[29] if k not in lists[30]]
    if list(extra) != [f"{CP}/LOCK_PAINTED_CHAR_ACTION_T6_SPEAKER_GROOVE_V3.json"] or gone:
        mism.append(f"locks_now30 must add only the T6 v3 record to locks_now29 (got {sorted(extra)}, dropped {gone})")
# locks_now31 = locks_now30 + exactly the T6 headphones record (rename, t1043s5696);
# the speaker record stays listed (superseded, file byte-identical).
if 30 in lists and 31 in lists:
    extra = {k: v for k, v in lists[31].items() if lists[30].get(k) != v}
    gone = [k for k in lists[30] if k not in lists[31]]
    if list(extra) != [HPH] or gone:
        mism.append(f"locks_now31 must add only the T6 headphones record to locks_now30 (got {sorted(extra)}, dropped {gone})")
# The rename: same pinned files and digest; supersedes the speaker record at its exact sha;
# tools/locks_now31.superseded says speaker -> headphones.
hp, sp = (json.load(open(os.path.join(B, p))) for p in (HPH, SPK))
sup = hp.get("supersedes") or {}
ren = {
    "same_files": hp.get("files") == sp.get("files"),
    "same_file_count": hp.get("file_count") == sp.get("file_count") == len(sp.get("files") or {}) == sup.get("file_count"),
    "same_digest": hp.get("files_digest_sha256") == sp.get("files_digest_sha256") == sup.get("files_digest_sha256"),
    "supersedes_speaker_sha": sup.get("path") == SPK and sup.get("lock_file_sha256") == sha(SPK),
    "superseded_list": any(l.split("|")[:4] == [sha(SPK), SPK, "superseded", HPH]
                           for l in open(os.path.join(B, "tools/locks_now31.superseded")) if not l.startswith("#")),
}
out["t6_rename"] = ren
mism += [f"T6 headphones rename: {k}" for k, ok in ren.items() if not ok]
for lp in wanted:
    actual = sha(lp)
    rec = {"sha256": actual, "in_lists": {n: (l.get(lp) == actual if lp in l else "absent") for n, l in lists.items()}}
    if latest.get(lp) != actual: mism.append(f"lock record {lp} hash != latest list")
    m = json.load(open(os.path.join(B, lp)))
    rec["status"] = m.get("status"); rec["locked_at_ct"] = m.get("locked_at_ct") or m.get("decided_at_ct")
    files = m.get("files")
    if isinstance(files, dict) and lp == HOVERS:
        bad = [k for k, expected in files.items() if not repo_matches(k, expected)]
        rec["files"] = len(files); rec["mismatched"] = bad[:20]; rec["mismatch_count"] = len(bad)
        mism += [f"{lp}: {b}" for b in bad]
    elif isinstance(files, dict):
        # A key is brain-relative (designs/, scenes/), absolute (the S5 v45 record also pins
        # files outside the brain), or relative to the record's own folder.
        res = lambda k: k if k.startswith(("designs/", "scenes/", "/")) else os.path.dirname(lp) + "/" + k
        bad = [k for k, v in files.items() if not os.path.exists(os.path.join(B, res(k))) or sha(res(k)) != v]
        rec["files"] = len(files); rec["mismatched"] = bad[:20]; rec["mismatch_count"] = len(bad)
        mism += [f"{lp}: {b}" for b in bad]
    if "frames" in m and isinstance(m["frames"], dict) and "dusk" in m["frames"]:
        fr = m["frames"]["dusk"]; ok = sha(fr["path"]) == fr["sha256"]
        rec["dusk_plate_ok"] = ok
        if not ok: mism.append(f"{lp}: dusk plate")
    # Poster R2: unlike char locks it uses explicit tool/template/sprite
    # pins, not a files dict. Check R2 (never substitute the old V3 file).
    if lp.endswith("LOCK_POSTER_M2_V3_R2.json"):
        parent = os.path.dirname(lp)
        checks = {}
        for group in ("tool_pins", "template_pins"):
            for p, h in m[group].items():
                checks[f"{group}/{p}"] = sha(f"{parent}/{p}") == h
        checks["recreated_script"] = sha(m["recreated_script"]["path"]) == m["recreated_script"]["sha256"]
        for key in ("path", "copy_path"):
            checks[f"sprite/{key}"] = sha(m["sprite"][key]) == m["sprite"]["sha256"]
        old = m["supersedes"]
        checks["revision_1_untouched"] = sha(old["path"]) == old["lock_file_sha256"]
        rec["poster_pins"] = checks
        mism += [f"{lp}: {p}" for p, ok in checks.items() if not ok]
    out["locks"][lp] = rec
# builds_on of every lock that has one (E2 v3, v5_2, nod v4), cross-checked against the real files
for lp in wanted:
    for p, h in (json.load(open(os.path.join(B, lp))).get("builds_on") or {}).items():
        if not isinstance(h, str) or "/" not in p: continue  # some entries name a lock, not a file
        if not (len(h) == 64 and all(c in "0123456789abcdef" for c in h)): continue  # prose entries (e.g. S5 v45's unlocked-history note)
        ok = sha(p) == h; out["deps"][f"{os.path.basename(lp)}: {p}"] = ok
        if not ok: mism.append(f"{os.path.basename(lp)} builds_on {p}")
out["mismatches"] = mism
out["result"] = "PASS" if not mism else "FAIL"
os.makedirs(REPORT, exist_ok=True)  # --report may name a new directory (mkdir -p)
json.dump(out, open(f"{REPORT}/lock_check.json", "w"), indent=1)
print(json.dumps({k: v for k, v in out.items() if k != "locks"}, indent=1))
for k, v in out["locks"].items(): print(k, {x: y for x, y in v.items() if x != "mismatched"})
sys.exit(0 if not mism else 1)
