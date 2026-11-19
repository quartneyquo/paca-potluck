import type { Reply } from "./potluck";

const foods: [RegExp, string][] = [
  [/dumpling|gyoza|mandu|potsticker|momo/i, "🥟"],
  [/tamale/i, "🫔"],
  [/taco/i, "🌮"],
  [/sushi|maki roll/i, "🍣"],
  [/curry/i, "🍛"],
  [/pizza/i, "🍕"],
  [/spaghetti|lasagna|pasta|noodle|mac.*cheese/i, "🍝"],
  [/ramen|pho\b/i, "🍜"],
  [/pie\b|tart\b|galette|quiche/i, "🥧"],
  [/cake|cupcake/i, "🍰"],
  [/cooki|biscotti/i, "🍪"],
  [/brownie|chocolate/i, "🍫"],
  [/cornbread/i, "🌽"],
  [/brussels? sprouts?/i, "🥬"],
  [/bread|rolls\b|croissant|stuffing/i, "🍞"],
  [/salad|greens|slaw/i, "🥗"],
  [/potato/i, "🥔"],
  [/corn\b/i, "🌽"],
  [/turkey|chicken|roast duck/i, "🍗"],
  [/ham\b|roast beef|brisket/i, "🍖"],
  [/soup|chili|stew/i, "🥣"],
  [/rice/i, "🍚"],
  [/cider|punch|lemonade|juice/i, "🍹"],
  [/wine|sangria/i, "🍷"],
  [/coffee|cocoa|tea\b/i, "☕"],
  [/fruit|berr(y|ies)/i, "🍓"],
];
export function foodMark(dish: string, course: Reply["category"]) {
  return (
    foods.find(([pattern]) => pattern.test(dish))?.[1] ??
    { Main: "🍽️", Side: "🥣", Dessert: "🍮", Drink: "🥤", Other: "🍽️" }[course]
  );
}

export function dishArt(dish: string) {
  const cuts: [RegExp, string][] = [
    [/cornbread/i, "cornbread"],
    [/brussels? sprouts?/i, "sprouts"],
    [/(sweet potato|pumpkin) pie/i, "pie"],
    [/apple cider|spiced cider/i, "cider"],
  ];
  const match = cuts.find(([pattern]) => pattern.test(dish));
  return match ? "/art/table/" + match[1] + ".webp" : undefined;
}
