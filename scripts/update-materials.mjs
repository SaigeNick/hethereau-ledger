// Rebuilds src/data/materials.json, the cost tables behind the materials
// planner, from the community datamine (Waifus-Grace/NTE_Assets). Everything
// comes straight from the game's own tables: ascension (breakthrough) costs,
// the four combat abilities' level-up costs, and the level EXP curve.
//
//   node scripts/update-materials.mjs [--ref main]

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import sharp from 'sharp'

const args = process.argv.slice(2)
const ref = args.includes('--ref') ? args[args.indexOf('--ref') + 1] : 'main'
const RAW = `https://raw.githubusercontent.com/Waifus-Grace/NTE_Assets/${ref}/`

async function getJson(path) {
  const res = await fetch(RAW + path)
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
  return res.json()
}
const rowsOf = (table) => (Array.isArray(table) ? table[0].Rows : table.Rows)

const loc = await getJson('Localization/en/game.json')
function nameOf(field) {
  if (!field) return ''
  const ns = String(field.TableId ?? '').split('.').pop()
  return (loc[ns]?.[field.Key] || field.LocalizedString || '').trim()
}

const [characters, breakthroughs, abilities, upgrade, items, capital, forks, forkBreak, forkUpgrade, sourceRows, sourceDetails] = await Promise.all([
  getJson('DataTable/Character/DT_Character.json').then(rowsOf),
  getJson('DataTable/Character/DT_CharacterBreakthroughDataTable.json').then(rowsOf),
  getJson('DataTable/Character/DT_CharacterAbilityConfig.json').then(rowsOf),
  getJson('DataTable/Character/DT_CharacterUpgradeDataTable.json').then(rowsOf),
  getJson('DataTable/Inventory/DT_ItemConfig.json').then(rowsOf),
  getJson('DataTable/Inventory/DT_CapitalItemConfig.json').then(rowsOf),
  getJson('DataTable/Fork/DT_ForkItemData.json').then(rowsOf),
  getJson('DataTable/Fork/DT_ForkBreakthroughData.json').then(rowsOf),
  getJson('DataTable/Fork/DT_ForkUpgradeData.json').then(rowsOf),
  getJson('DataTable/DT_OutputSourceRowData.json').then(rowsOf),
  getJson('DataTable/DT_OutputDetailSource.json').then(rowsOf),
])

// Portraits of anomalies and bosses from the in-game bestiary, and their names.
const actorNames = loc.ST_ActorName ?? {}
const abyss = loc.ST_AbyssBattle ?? {}
const HEADS = 'UI/MonsterManual/MonsterHeadIcon/200x200/'
// Which portrait files exist: try the likely spellings against the raw files (cached).
const headCache = new Map()
async function headExists(file) {
  if (!headCache.has(file)) headCache.set(file, fetch(RAW + HEADS + file, { method: 'HEAD' }).then((r) => r.ok))
  return headCache.get(file)
}
/** "mon_018_BP" / "Boss_07_BP_WorldBoss" / "WeeklyClone_Boss05" -> its name and portrait file, if any. */
async function actorOf(ref) {
  const m = /^(mon|boss)_?0*(\d+)(_\d)?/i.exec(ref.replace(/^WeeklyClone_/i, ''))
  if (!m) return null
  const kind = m[1].toLowerCase()
  const n = m[2]
  const nums = [...new Set([n, n.padStart(2, '0'), n.padStart(3, '0')])]
  const keys = [...(m[3] ? nums.map((x) => `${kind}_${x}${m[3]}`) : []), ...nums.map((x) => `${kind}_${x}`)]
  const name = keys.map((k) => actorNames[`${k}_Name`]).find(Boolean) || keys.map((k) => abyss[`${k}_BP`]).find(Boolean) || ''
  const files = [...keys, ...keys.map((k) => `${k}_2`)].flatMap((k) => [`${k}.png`, `${k[0].toUpperCase()}${k.slice(1)}.png`])
  let file
  for (const f of files) if (!file && (await headExists(f))) file = f
  return { name: name.trim(), file }
}

const portraits = new Map() // file key -> repo path
function portrait(actor) {
  if (!actor?.file) return undefined
  const key = 'p-' + actor.file.replace(/\.png$/i, '').toLowerCase()
  portraits.set(key, HEADS + actor.file)
  return key
}

/** Where the game says an item comes from, minus the generic selection boxes. */
async function sourcesOf(row, id) {
  const ids = sourceRows[row?.OutputSourceID ?? id]?.SourceArray ?? []
  const out = []
  let mobs
  for (const sid of ids) {
    if (/SelectionBox/i.test(sid)) continue
    const d = sourceDetails[sid]
    const name = d ? nameOf(d.ContentDesc) : ''
    if (!name || out.some((x) => x.name === name)) continue
    const jump = d.JumpToUIData ?? {}
    const params = (jump.UIParaming ?? []).filter(Boolean)
    if (jump.QuestUIType === 'EQuestUIType::QUT_MultiMonsterTrack') {
      // "Anomaly Drop": the game lists the anomalies its Track button points at.
      mobs = (await Promise.all(params.map(actorOf)))
        .filter((a) => a?.name)
        .map((a) => ({ name: a.name, img: portrait(a) }))
        .filter((a, i, all) => all.findIndex((b) => b.name === a.name) === i)
    }
    const boss = /Boss/i.test(params[0] ?? '') ? await actorOf(params[0]) : null
    // Exchanges and shops vs. things you go and do.
    out.push({ name, shop: d.Type === 'EItemOutputSource::OS_UI_PATH', ...(boss?.file ? { img: portrait(boss) } : {}) })
  }
  return { src: out, mobs }
}
const QUALITY = { ORANGE: 5, PURPLE: 4, BLUE: 3, GREEN: 2, WHITE: 1 }
const used = new Map()
function useItem(id) {
  if (used.has(id)) return
  const row = items[id] ?? capital[id] ?? capital[id[0].toUpperCase() + id.slice(1)]
  if (!row) throw new Error(`Unknown item ${id}`)
  const quality = QUALITY[String(row.ItemQuality ?? '').split('_').pop()] ?? 1
  const icon = row.ItemIconBig?.AssetPathName || row.ItemIcon?.AssetPathName || ''
  const entry = { name: nameOf(row.ItemName) || id, quality, icon }
  entry.row = row
  const desc = nameOf(row.Description).split('\n')[0].trim()
  if (desc) entry.desc = desc
  used.set(id, entry)
}

/** "A:5,B:2" -> [["A",5],["B",2]] */
function parseList(s) {
  return String(s ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const [id, n] = x.split(':')
      return [id.trim(), Number(n)]
    })
    .filter(([id, n]) => id && id !== '0' && n > 0)
}

function find(obj, key) {
  if (obj && typeof obj === 'object') {
    if (key in obj) return obj[key]
    for (const v of Object.values(obj)) {
      const r = find(v, key)
      if (r !== undefined) return r
    }
  }
  return undefined
}

// Breakthrough rows are grouped per character pack, with inconsistent casing.
const packs = new Map()
for (const [key, row] of Object.entries(breakthroughs)) {
  const m = /^(.*)_Breakthrough_(\d+)$/.exec(key)
  if (!m) continue
  const pack = m[1].toLowerCase()
  if (!packs.has(pack)) packs.set(pack, [])
  packs.get(pack)[Number(m[2])] = row
}

// The playable roster the site already shows, plus the protagonist.
const roster = JSON.parse(await readFile(new URL('../src/data/collection.json', import.meta.url), 'utf8')).characters
const ids = [...roster, '1046']

const chars = {}
for (const id of ids) {
  const char = characters[id]
  const packId = String(find(char, 'BreakthroughPackId') ?? '').replace(/_Breakthrough$/i, '').toLowerCase()
  const pack = packs.get(packId)
  const abil = abilities[id]?.CharacterAbilityList
  if (!pack || !abil) {
    console.warn(`skip ${id}: no ${!pack ? 'breakthrough pack ' + packId : 'abilities'}`)
    continue
  }
  // asc[s] = cost of breakthrough s (stage s-1 -> s), raising the cap to `cap`.
  const asc = pack.map((row, stage) => {
    const cost = [...parseList(row.NeedGolds), ...parseList(row.NeedItems)]
    cost.forEach(([i]) => useItem(i))
    return { stage, cap: row.MaxCharacterLevel, cost }
  })
  const combat = abil
    .filter((a) => a.Value.AbilityType === 'ECharacterAbilityType::Proactive')
    .sort((a, b) => a.Value.AbilityIndex - b.Value.AbilityIndex)
    .map((a) => ({
      key: a.Key,
      // levels[i] = cost to go from level i+1 to i+2, and the ascension stage it needs.
      levels: a.Value.LevelsCostItems.map((l) => {
        const cost = l.CostItems.filter((c) => c.Number > 0).map((c) => [c.ID, c.Number])
        cost.forEach(([i]) => useItem(i))
        return { stage: l.RequireTupoLevel, cost }
      }),
    }))
  if (combat.length !== 4) console.warn(`${id}: ${combat.length} combat abilities`)
  const group = String(find(char, 'CharacterGroupType') ?? '').split('_').pop()
  chars[id] = { group, asc, abilities: combat }
}

// Arcs: ascension packs, the EXP curve they level on, and the character group they suit.
const RANK = { ORANGE: 'S', PURPLE: 'A', BLUE: 'B' }
const arcs = {}
const arcExp = {}
for (const [id, row] of Object.entries(forks)) {
  const el = row.ElementData ?? {}
  const name = nameOf(row.ItemName)
  if (!name || !el.BreakthroughPackId) continue
  const pack = []
  for (let s = 0; forkBreak[`${el.BreakthroughPackId}_${s}`]; s++) {
    const r = forkBreak[`${el.BreakthroughPackId}_${s}`]
    const cost = [...parseList(r.NeedGolds), ...parseList(r.NeedItems)]
    cost.forEach(([i]) => useItem(i))
    pack.push({ stage: s, cap: r.MaxForkLevel, cost })
  }
  if (!pack.length) continue
  const curve = el.UpgradePackId
  if (!arcExp[curve]) {
    // arcExp[c][L] = EXP to go from arc level L to L+1.
    const e = [0]
    for (let lv = 1; lv < 80 && forkUpgrade[`${curve}_${lv + 1}`]; lv++) e.push(forkUpgrade[`${curve}_${lv + 1}`].NeedExp)
    arcExp[curve] = e
  }
  const quality = String(row.ItemQuality ?? '').split('_').pop()
  const icon = row.ItemIcon?.AssetPathName ?? ''
  arcs[id] = { name, rank: RANK[quality] ?? 'B', group: String(el.ApplyGroupType ?? '').split('_').pop(), curve, asc: pack, icon }
}

const ARC_EXP_ITEMS = { WeaponUpMaterial_lv1: 500, WeaponUpMaterial_lv2: 2500, WeaponUpMaterial_lv3: 10000 }
Object.keys(ARC_EXP_ITEMS).forEach(useItem)

// exp[L] = EXP to go from level L to L+1 (row L+1 in the game's table).
const exp = [0]
for (let lv = 1; lv < 80; lv++) exp.push(upgrade[`character_Upgrade_${lv + 1}`].NeedExp)

const EXP_ITEMS = { CharacterUpMaterial_lv1: 1000, CharacterUpMaterial_lv2: 5000, CharacterUpMaterial_lv3: 20000 }
Object.keys(EXP_ITEMS).forEach(useItem)

// Where each item comes from (needs network lookups for portraits, so after collecting).
for (const [id, entry] of used) {
  const { src, mobs } = await sourcesOf(entry.row, id)
  delete entry.row
  if (src.length) entry.src = src
  if (mobs?.length) entry.mobs = mobs
}

// Icons: the game's own item pictures, as small webp files in public/mat-icons.
await mkdir('public/mat-icons', { recursive: true })
for (const [id, item] of used) {
  const file = `public/mat-icons/${id.toLowerCase()}.webp`
  const src = item.icon.startsWith('/Game/UI/UI_Icon/') ? 'UI_Icon/' + item.icon.slice('/Game/UI/UI_Icon/'.length).split('.')[0] + '.png' : ''
  delete item.icon
  if (existsSync(file)) {
    item.icon = true
    continue
  }
  if (!src) continue
  const res = await fetch(RAW + src)
  if (!res.ok) {
    console.warn(`no icon for ${id}: ${src}`)
    continue
  }
  const img = await sharp(Buffer.from(await res.arrayBuffer())).resize(96, 96, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 85 }).toBuffer()
  await writeFile(file, img)
  item.icon = true
}

for (const [id, arc] of Object.entries(arcs)) {
  const file = `public/mat-icons/${id.toLowerCase()}.webp`
  const src = arc.icon.startsWith('/Game/UI/UI_Icon/') ? 'UI_Icon/' + arc.icon.slice('/Game/UI/UI_Icon/'.length).split('.')[0] + '.png' : ''
  delete arc.icon
  if (existsSync(file)) {
    arc.icon = true
    continue
  }
  if (!src) continue
  const res = await fetch(RAW + src)
  if (!res.ok) {
    console.warn(`no icon for arc ${id}: ${src}`)
    continue
  }
  const img = await sharp(Buffer.from(await res.arrayBuffer())).resize(96, 96, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 85 }).toBuffer()
  await writeFile(file, img)
  arc.icon = true
}

for (const [key, src] of portraits) {
  const file = `public/mat-icons/${key}.webp`
  if (existsSync(file)) continue
  const res = await fetch(RAW + src)
  if (!res.ok) {
    console.warn(`no portrait ${src}`)
    continue
  }
  const img = await sharp(Buffer.from(await res.arrayBuffer())).resize(96, 96, { fit: 'cover', position: 'top' }).webp({ quality: 82 }).toBuffer()
  await writeFile(file, img)
}

const out = {
  source: `Waifus-Grace/NTE_Assets@${ref}`,
  items: Object.fromEntries([...used].sort(([a], [b]) => (a < b ? -1 : 1))),
  exp,
  expItems: EXP_ITEMS,
  chars,
  arcs: Object.fromEntries(Object.entries(arcs).sort(([, a], [, b]) => (a.rank !== b.rank ? (a.rank < b.rank ? 1 : -1) : a.name.localeCompare(b.name)))),
  arcExp,
  arcExpItems: ARC_EXP_ITEMS,
}
await writeFile(new URL('../src/data/materials.json', import.meta.url), JSON.stringify(out) + '\n')
console.log(`materials.json: ${Object.keys(chars).length} characters, ${Object.keys(arcs).length} arcs, ${used.size} items`)
