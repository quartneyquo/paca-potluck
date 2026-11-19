import { dishArt, foodMark } from "@/lib/dishArt";
import type { EventInfo, Reply } from "@/lib/potluck";

type MenuRow = {
  id: string;
  person: { name: string };
  dish: string;
  category: Reply["category"];
};

const courses = {
  Main: "Mains",
  Side: "Sides",
  Dessert: "Desserts",
  Drink: "Drinks",
  Other: "Also on the table",
};
export function MenuPaper({
  event,
  dishes,
  linked,
  image,
}: {
  event: Pick<EventInfo, "title" | "theme" | "count">;
  dishes?: MenuRow[];
  linked: boolean;
  image?: { url: string; alt: string } | null;
}) {
  return (
    <div className="menuCloth" data-theme={event.theme}>
      <div className="menuPaper">
        <header className="menuHeading">
          <p>{event.title}</p>
          <h2>Potluck menu</h2>
          <span aria-hidden="true">✦</span>
        </header>
        {image && (
          <img className="menuPainting" src={image.url} alt={image.alt} />
        )}
        {!dishes ? (
          <p className="menuEmpty" role="status">
            Loading the menu…
          </p>
        ) : !dishes.length ? (
          <div className="menuEmpty">
            <span aria-hidden="true">🍽️</span>
            <p>The table is set. Add the first dish with your place card.</p>
          </div>
        ) : (
          (Object.keys(courses) as (keyof typeof courses)[]).map((course) => {
            const rows = dishes.filter((r) => r.category === course);
            if (!rows.length) return null;
            return (
              <section className="menuCourse" key={course}>
                <h3>{courses[course]}</h3>
                <ul>
                  {rows.map((r) => (
                    <li key={r.id}>
                      <span className="dishPortrait" aria-hidden="true">
                        {dishArt(r.dish) ? (
                          <img src={dishArt(r.dish)} alt="" />
                        ) : (
                          foodMark(r.dish, r.category)
                        )}
                      </span>
                      <div>
                        <strong>{r.dish}</strong>
                        <small>From {r.person.name}</small>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })
        )}
        <div className="menuTotals">
          <span>
            {dishes &&
              dishes.length + " " + (dishes.length === 1 ? "dish" : "dishes")}
          </span>
          <span>
            {event.count}{" "}
            {linked
              ? event.count === 1
                ? "place card"
                : "place cards"
              : "attending"}
          </span>
        </div>
      </div>
    </div>
  );
}
