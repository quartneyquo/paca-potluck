import { potluckOrigin } from "./publicHost";

type Dish = { going: boolean; dish: string };
type MenuEvent = { title: string; theme: "winter" | "harvest" };

export function menuSnapshot(event: MenuEvent, rows: Dish[]) {
  const names = [
    ...new Set(
      rows
        .filter((row) => row.going && row.dish.trim())
        .map((row) => row.dish.trim()),
    ),
  ].sort();
  const key = JSON.stringify([event.title, event.theme, names]);
  return { names, key, legacyKey: JSON.stringify(names) };
}

export const mascotReference = potluckOrigin + "/art/alpacas.webp";

export function illustrationPlan(event: MenuEvent, names: string[]) {
  const accent = event.theme === "winter" ? "a pine sprig" : "a russet maple leaf";
  const title = JSON.stringify(event.title.slice(0, 80));
  const brief = `Match the mascot reference: Poppy's coral bow, ivory curls, rosy cheeks and smiling eyes. Draw Poppy and the scarf alpaca sharing the foods on little plates. Soft gouache, cranberry and peach, plain ivory paper with ${accent}. No room, grids or lettering. For ${title}, draw: `;
  const compact = `Match reference: Poppy's coral bow, round face and curly fleece. Ivory ground, ${accent}, separate plates, no text. ${title} foods: `;
  const prefix = (brief + JSON.stringify(names)).length <= 512 ? brief : compact;
  const featured: string[] = [];
  for (const name of names) {
    if ((prefix + JSON.stringify([...featured, name])).length <= 512)
      featured.push(name);
  }
  return { prompt: prefix + JSON.stringify(featured), featured };
}
