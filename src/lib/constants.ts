/**
 * 電源種別の積み上げ順と配色。
 *
 * 色は「隣り合う系列が色覚特性によらず見分けられること」を検証した並びなので、
 * 並び順を変える場合は配色も再検証すること。データに無い種別（太陽光など）は
 * 末尾のグレーにまとめず、公開された場合に備えて名前付きで定義しておく。
 */
export const SOURCE_STYLES: Array<{ source: string; light: string; dark: string }> = [
  { source: "原子力", light: "#6a4ce2", dark: "#9887ef" },
  { source: "火力（石炭）", light: "#f47230", dark: "#e76624" },
  { source: "火力（ガス）", light: "#00b894", dark: "#00a888" },
  { source: "火力（石油）", light: "#ec4647", dark: "#eb6263" },
  { source: "水力", light: "#257de0", dark: "#338ced" },
  { source: "その他", light: "#f2a600", dark: "#d28e05" },
  { source: "", light: "#9aa1ab", dark: "#7c838e" },
];

// 電力会社コーポレートカラー / エリア近傍JR各社カラーを参考に設定
// 10エリアすべて異なる色相ファミリーで視認性を確保
export const FLOW_AREA_COLORS: Record<string, string> = {
  北海道: "#8fc31f", // 黄緑 — JR北海道の萌黄色
  東北: "#1b813e",   // 緑 — 東北電力コーポレートカラー
  東京: "#ec222e",   // 赤 — 東京電力コーポレートカラー
  中部: "#f77f00",   // オレンジ — 中部電力 / JR東海カラー
  北陸: "#2a56c6",   // 青 — 北陸電力ブルー
  関西: "#d4a017",   // 琥珀 — 関西電力暖色系（中部オレンジと差別化した黄系）
  中国: "#e85298",   // マゼンタ — 中国電力の赤系を色相シフト
  四国: "#7b54a3",   // 紫 — 四国電力（水色は北陸・沖縄と近いため独自色）
  九州: "#a0522d",   // テラコッタ — JR九州の赤系を褐色方向へ
  沖縄: "#00afb9",   // ティール — 沖縄電力
  default: "#577590",
};

export const AREA_ANCHOR_FALLBACKS: Record<string, { x: number; y: number }> = {
  北海道: { x: 760, y: 82 },
  東北: { x: 695, y: 155 },
  東京: { x: 724, y: 236 },
  中部: { x: 620, y: 292 },
  北陸: { x: 598, y: 220 },
  関西: { x: 540, y: 342 },
  中国: { x: 436, y: 366 },
  四国: { x: 482, y: 426 },
  九州: { x: 360, y: 462 },
  沖縄: { x: 230, y: 520 },
  default: { x: 610, y: 300 },
};

export const AREA_LAYOUT_BOUND_FALLBACKS: Record<string, { xMin: number; xMax: number; yMin: number; yMax: number }> = {
  北海道: { xMin: 640, xMax: 845, yMin: 38, yMax: 156 },
  東北: { xMin: 610, xMax: 770, yMin: 116, yMax: 226 },
  東京: { xMin: 650, xMax: 820, yMin: 194, yMax: 292 },
  中部: { xMin: 520, xMax: 700, yMin: 244, yMax: 350 },
  北陸: { xMin: 528, xMax: 655, yMin: 174, yMax: 264 },
  関西: { xMin: 472, xMax: 595, yMin: 302, yMax: 392 },
  中国: { xMin: 338, xMax: 504, yMin: 320, yMax: 406 },
  四国: { xMin: 418, xMax: 540, yMin: 392, yMax: 476 },
  九州: { xMin: 246, xMax: 430, yMin: 404, yMax: 528 },
  沖縄: { xMin: 146, xMax: 306, yMin: 468, yMax: 540 },
  default: { xMin: 30, xMax: 890, yMin: 30, yMax: 530 },
};

export const AREA_DISPLAY_ORDER = ["北海道", "東北", "東京", "中部", "北陸", "関西", "中国", "四国", "九州", "沖縄"];

export const MAP_VIEWBOX = {
  // 日本の緯度経度範囲を、北緯36度付近の縦横比に近づけた寸法
  width: 780,
  height: 800,
  padding: 30,
};

export const MAX_ANIMATED_FLOW_LINES_PER_AREA = 16;

export const FLOW_AREA_NAME_SET = new Set<string>([
  "北海道",
  "東北",
  "東京",
  "中部",
  "北陸",
  "関西",
  "中国",
  "四国",
  "九州",
  "沖縄",
]);

export type DashboardSectionId =
  | "summary"
  | "jepx"
  | "areaCards"
  | "generatorStatus"
  | "generation"
  | "composition"
  | "reserve"
  | "totals"
  | "congestion"
  | "network"
  | "diagnostics"
  | "rankings";

export const DASHBOARD_SECTION_OPTIONS: Array<{ id: DashboardSectionId; label: string }> = [
  { id: "summary", label: "全国サマリー" },
  { id: "jepx", label: "JEPXスポット" },
  // ── 発電グループ ──
  { id: "generation", label: "発電トレンド" },
  { id: "composition", label: "発電構成" },
  { id: "totals", label: "発電・連系概要" },
  { id: "generatorStatus", label: "発電機別状況" },
  { id: "rankings", label: "ランキング" },
  // ── 需給・潮流グループ ──
  { id: "reserve", label: "需要・予備率" },
  { id: "congestion", label: "連系線混雑度" },
  { id: "diagnostics", label: "潮流詳細" },
  { id: "areaCards", label: "エリア需給" },
  { id: "network", label: "ネットワーク" },
];

/** Swappable block IDs — more granular than DashboardSectionId because
 *  some section IDs map to multiple visual blocks (e.g. summary → top/bottom). */
export type DashboardBlockId =
  | "summary-top"
  | "jepx"
  | "generation"
  | "totals-generation"
  | "generatorStatus"
  | "rankings"
  | "reserve-trend"
  | "totals-intertie"
  | "congestion"
  | "diagnostics"
  | "summary-bottom"
  | "areaCards"
  | "reserve-snapshot"
  | "network";

export type DashboardBlockDef = {
  blockId: DashboardBlockId;
  label: string;
  /** Which DashboardSectionId(s) control visibility for this block */
  visibilityKey: DashboardSectionId | DashboardSectionId[];
};

/** Zone A: above the sticky time-snapshot bar (daily aggregate data) */
export const ZONE_A_BLOCKS: DashboardBlockDef[] = [
  { blockId: "summary-top", label: "全国サマリー（上）", visibilityKey: "summary" },
  { blockId: "jepx", label: "JEPXスポット", visibilityKey: "jepx" },
  { blockId: "generation", label: "発電トレンド/構成", visibilityKey: ["generation", "composition"] },
  { blockId: "totals-generation", label: "エリア別日量発電", visibilityKey: "totals" },
  { blockId: "generatorStatus", label: "発電機別状況", visibilityKey: "generatorStatus" },
  { blockId: "rankings", label: "ランキング", visibilityKey: "rankings" },
  { blockId: "reserve-trend", label: "予備率推移", visibilityKey: "reserve" },
  { blockId: "totals-intertie", label: "連系線潮流トレンド", visibilityKey: "totals" },
  { blockId: "congestion", label: "連系線混雑度", visibilityKey: "congestion" },
  { blockId: "diagnostics", label: "潮流詳細", visibilityKey: "diagnostics" },
];

/** Zone B: below the sticky time-snapshot bar (slot-synced snapshots) */
export const ZONE_B_BLOCKS: DashboardBlockDef[] = [
  { blockId: "summary-bottom", label: "全国サマリー（下）", visibilityKey: "summary" },
  { blockId: "areaCards", label: "エリア需給カード", visibilityKey: "areaCards" },
  { blockId: "reserve-snapshot", label: "需要・予備力スナップショット", visibilityKey: "reserve" },
  { blockId: "network", label: "ネットワーク", visibilityKey: "network" },
];

/**
 * 地域間連系線の定義。値が正のとき sourceArea → targetArea の向き。
 *
 * referenceCapacityMw は OCCTO「2025〜2034年度の連系線の運用容量（年間・長期）」の代表値。
 * https://www.occto.or.jp/news/renkeisenriyou_oshirase_2024_250301_renkeisen_unyouyouryou.html
 * 実際の運用容量は日・時間帯・方向で変わるため、比率は「混雑」の判定には使えない。
 */
export type IntertieDefinition = {
  name: string;
  shortName: string;
  sourceArea: string;
  targetArea: string;
  referenceCapacityMw: number;
};

export const INTERTIE_DEFINITIONS: IntertieDefinition[] = [
  { name: "北海道・本州間電力連系設備", shortName: "北本連系", sourceArea: "北海道", targetArea: "東北", referenceCapacityMw: 900 },
  { name: "相馬双葉幹線", shortName: "相馬双葉幹線", sourceArea: "東北", targetArea: "東京", referenceCapacityMw: 5730 },
  { name: "周波数変換設備", shortName: "周波数変換設備", sourceArea: "東京", targetArea: "中部", referenceCapacityMw: 2100 },
  { name: "三重東近江線", shortName: "三重東近江線", sourceArea: "中部", targetArea: "関西", referenceCapacityMw: 2780 },
  { name: "越前嶺南線", shortName: "越前嶺南線", sourceArea: "北陸", targetArea: "関西", referenceCapacityMw: 1930 },
  { name: "南福光連系所・南福光変電所の連系設備", shortName: "南福光連系設備", sourceArea: "北陸", targetArea: "関西", referenceCapacityMw: 300 },
  { name: "西播東岡山線・山崎智頭線", shortName: "西播東岡山線・山崎智頭線", sourceArea: "関西", targetArea: "中国", referenceCapacityMw: 4710 },
  { name: "阿南紀北直流幹線", shortName: "阿南紀北直流幹線", sourceArea: "関西", targetArea: "四国", referenceCapacityMw: 1400 },
  { name: "本四連系線", shortName: "本四連系線", sourceArea: "中国", targetArea: "四国", referenceCapacityMw: 1200 },
  { name: "関門連系線", shortName: "関門連系線", sourceArea: "中国", targetArea: "九州", referenceCapacityMw: 2780 },
];

/**
 * 「フェンス」は複数の送電線をまとめた断面の合計値で、特定の2エリア間の線ではない。
 * 公開データだけでは向きと相手エリアを確定できないため、エリア間の線や収支には使わない。
 */
export const INTERTIE_FENCE_NAMES = ["北陸フェンス", "中部フェンス", "関西フェンス"];

export const JAPAN_GEO_BOUNDS = {
  latMin: 24.0,
  latMax: 45.8,
  lonMin: 122.8,
  lonMax: 146.2,
};
