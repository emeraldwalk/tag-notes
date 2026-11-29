/** LibreLinkUp's trend (1 falling fast … 5 rising fast) as an arrow. */
export const TREND_ARROWS: Record<number, string> = { 1: '↓', 2: '↘', 3: '→', 4: '↗', 5: '↑' };

export const trendArrow = (trend: number | null | undefined) => (trend ? (TREND_ARROWS[trend] ?? '') : '');
