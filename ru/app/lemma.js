// Начальные формы русских слов. Таблица «словоформа -> лемма» построена при сборке
// (pymorphy3) по всему синодальному тексту, поэтому запросы и индексы согласованы.
import { forms } from "./data.js";

let table = null;
export async function initLemmas() {
  table ??= await forms();
}

const fold = (w) => w.toLowerCase().replace(/ё/g, "е");
export const lemma = (word) => {
  const w = fold(word);
  return table?.[w] || w;
};
export const tokens = (text) => fold(text).match(/[а-яе]+(?:-[а-яе]+)*/g) || [];
