import type { Person, Reply } from "./potluck";

export const sampleSlug = "660545025a44aaf71b1366458e680d6f";
export const sampleTitle = "AI Valley & Friends Holiday Gathering (sample)";
export const sampleTable: {
  id: string;
  person: Person;
  dish: string;
  category: Reply["category"];
}[] = [
  {
    id: "maya",
    person: { name: "Maya", avatar: "Biscuit", color: "#ffd9bf" },
    dish: "Brown butter cornbread",
    category: "Side",
  },
  {
    id: "leo",
    person: { name: "Leo", avatar: "Sage", color: "#d4e4c7" },
    dish: "Roasted Brussels sprouts",
    category: "Side",
  },
  {
    id: "courtney",
    person: { name: "Courtney", avatar: "Poppy", color: "#ffd4dc" },
    dish: "Sweet potato pie",
    category: "Dessert",
  },
  {
    id: "sam",
    person: { name: "Sam", avatar: "Honey", color: "#e4d9f4" },
    dish: "Spiced apple cider",
    category: "Drink",
  },
];
