import { scripts } from "./dialogue-scripts";

const names = [
  "Pico",
  "Lima",
  "Nara",
  "Porto",
  "Bern",
  "Siena",
  "Lyon",
  "Kyoto",
  "Bonn",
  "Bremen",
  "Roma",
  "Berlin",
  "Delhi",
  "Oslo",
  "Lisboa",
  "Praha",
];
export const variants = [
  "normal",
  "switch",
  "accent",
  "emoji",
  "lineBreak",
  "clockChange",
  "midnight",
  "birthday",
  "revoked",
  "observer",
  "newHousehold",
  "newPhone",
  "newScopes",
  "wrongQuote",
  "damaged",
  "expired",
  "future",
  "mask",
  "staleFocus",
  "longHistory",
] as const;
export type Variant = (typeof variants)[number];
export function homes() {
  return scripts.flatMap(({ language }, index) =>
    names.map((city, shape) => {
      // Numbers are synthetic identities, not user data. Two adult profiles
      // can share the same first name without sharing an account.
      const adults = 1 + (shape % 3);
      const children = Math.floor(shape / 4);
      return {
        id: index * names.length + shape,
        language,
        index,
        city,
        adults,
        children,
        shape,
        secondLanguage: scripts[(index + 1 + shape) % scripts.length].language,
        edit: shape % 2 === 0,
        short: shape % 4 < 2,
        warm: shape % 4 === 0,
      };
    }),
  );
}
export type Home = ReturnType<typeof homes>[number];
export function scenario(home: Home, variant: Variant) {
  const first = scripts[home.index];
  const next = variant === "switch" ? scripts.find((x) => x.language === home.secondLanguage)! : first;
  const intro = first.plan.replace("@", home.city);
  const plan =
    variant === "lineBreak"
      ? intro.replaceAll(" ", "\n")
      : variant === "accent"
        ? intro.normalize("NFD")
        : variant === "emoji"
          ? intro + " 😅"
          : variant === "mask"
            ? intro + " test@redaction.example"
            : intro;
  const questions = [plan, first.tangent, next.change, next.recall.replace("@", home.city), next.vent];
  const start = Date.parse(
    variant === "clockChange"
      ? "2027-03-28T00:59:40Z"
      : variant === "midnight"
        ? "2027-03-17T22:59:40Z"
        : "2027-03-17T10:00:00Z",
  );
  return {
    id: home.language + "-" + home.shape + "-" + variant,
    questions,
    start,
    language: home.language,
    after: next.language,
  };
}
