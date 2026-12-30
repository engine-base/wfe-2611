/* global module */
// 外の住所から字を読む @font-face を、組み立ての時に落とす（K-2068）。
//   ガントの部品（@svar-ui/react-gantt/all.css）は Roboto と Open Sans を cdn.svar.dev から読む決めを持つ。Kaname の字は --k-font だけなので要らず、
//   開くたびに CSP（font-src 'self' data:）に止められて誤りが出ていた。CSP は緩めず、外の字を読む決めのほうを無くす
const OUTSIDE = /url\(\s*["']?(?:https?:)?\/\//i;

const plugin = () => ({
  postcssPlugin: "kaname-no-outside-font",
  AtRule: {
    "font-face": (rule) => {
      if (rule.some((d) => d.type === "decl" && d.prop.toLowerCase() === "src" && OUTSIDE.test(d.value))) rule.remove();
    },
  },
});
plugin.postcss = true;
module.exports = plugin;
