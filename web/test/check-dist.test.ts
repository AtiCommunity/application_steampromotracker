// @vitest-environment node
import { expect, test } from "vitest";
import { checkDist } from "../build/check-dist.ts";

const clean = {
  "index.html": '<!doctype html><link rel="stylesheet" href="/assets/a.css">'
    + '<script type="module" crossorigin src="/assets/a.js"></script><div id="root"></div>',
  "assets/a.css": '@font-face{src:url(/assets/f.woff2)}.on{color:red}',
};

test("une construction propre n'a aucune violation", () => {
  expect(checkDist(clean)).toEqual([]);
});

test.each([
  ["script en ligne", "index.html", "<script>alert(1)</script>"],
  ["feuille en ligne", "index.html", "<style>a{}</style>"],
  ["attribut style", "index.html", '<div style="color:red"></div>'],
  ["gestionnaire en ligne", "index.html", '<img src="/x.png" onerror="x()">'],
  ["script d'un autre site", "index.html", '<script src="https://ailleurs.test/x.js"></script>'],
  ["lien d'un autre site", "index.html", '<link rel="stylesheet" href="//ailleurs.test/x.css">'],
  ["données dans la feuille", "assets/a.css", 'a{background:url("data:image/png;base64,AA==")}'],
  ["ressource d'un autre site", "assets/a.css", "a{background:url(https://ailleurs.test/x.png)}"],
  ["feuille importée d'ailleurs", "assets/a.css", "a{background:url( '//ailleurs.test/x.png')}"],
])("%s : une violation qui nomme le fichier", (_name, file, added) => {
  const files = { ...clean, [file]: `${clean[file as keyof typeof clean]}${added}` };
  const found = checkDist(files);
  expect(found).toHaveLength(1);
  expect(found[0]).toContain(file);
});
