/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Small sample decks to try the app with. Original content.

/** @typedef {{ front: string, back?: string, tags?: string }} SampleCard */
/** @typedef {{ id: string, name: string, description: string, cards: SampleCard[] }} SampleDeck */

/** @type {SampleDeck[]} */
export const SAMPLE_DECKS = [
  {
    id: "capitals",
    name: "World capitals",
    description: "Fifteen countries and their capital cities, plus two fill-in-the-gap sentences.",
    cards: [
      { front: "Japan", back: "Tokyo", tags: "asia" },
      { front: "Canada", back: "Ottawa", tags: "americas" },
      { front: "Australia", back: "Canberra", tags: "oceania" },
      { front: "Brazil", back: "Brasília", tags: "americas" },
      { front: "Egypt", back: "Cairo", tags: "africa" },
      { front: "Kenya", back: "Nairobi", tags: "africa" },
      { front: "Norway", back: "Oslo", tags: "europe" },
      { front: "Peru", back: "Lima", tags: "americas" },
      { front: "Vietnam", back: "Hanoi", tags: "asia" },
      { front: "Morocco", back: "Rabat", tags: "africa" },
      { front: "New Zealand", back: "Wellington", tags: "oceania" },
      { front: "Turkey", back: "Ankara", tags: "europe asia" },
      { front: "Argentina", back: "Buenos Aires", tags: "americas" },
      { front: "Thailand", back: "Bangkok", tags: "asia" },
      { front: "Portugal", back: "Lisbon", tags: "europe" },
      { front: "{{c1::Canberra}} was built as a planned city to be the capital of {{c2::Australia}}.", back: "Chosen as a compromise between Sydney and Melbourne.", tags: "oceania" },
      { front: "The capital of Canada, {{c1::Ottawa::city}}, lies in the province of {{c2::Ontario}}.", tags: "americas" },
    ],
  },
  {
    id: "spanish",
    name: "Spanish basics",
    description: "Everyday Spanish words and phrases, with one cloze card.",
    cards: [
      { front: "hola", back: "hello", tags: "greetings" },
      { front: "gracias", back: "thank you", tags: "greetings" },
      { front: "por favor", back: "please", tags: "greetings" },
      { front: "el agua", back: "water\n*Feminine, but takes* el *in the singular.*", tags: "nouns" },
      { front: "la casa", back: "house, home", tags: "nouns" },
      { front: "el perro", back: "dog", tags: "nouns animals" },
      { front: "el gato", back: "cat", tags: "nouns animals" },
      { front: "el libro", back: "book", tags: "nouns" },
      { front: "rojo / roja", back: "red", tags: "adjectives colours" },
      { front: "grande", back: "big", tags: "adjectives" },
      { front: "pequeño / pequeña", back: "small", tags: "adjectives" },
      { front: "comer", back: "to eat", tags: "verbs" },
      { front: "beber", back: "to drink", tags: "verbs" },
      { front: "hablar", back: "to speak", tags: "verbs" },
      { front: "mañana", back: "tomorrow\n*la mañana* = the morning", tags: "time" },
      { front: "{{c1::Buenos días}} means **good morning**.", tags: "greetings" },
    ],
  },
  {
    id: "shortcuts",
    name: "Keyboard shortcuts",
    description: "Handy Windows and browser shortcuts, and Mnemos's own.",
    cards: [
      { front: "Copy the selection", back: "`Ctrl` + `C`", tags: "windows editing" },
      { front: "Paste", back: "`Ctrl` + `V`", tags: "windows editing" },
      { front: "Cut the selection", back: "`Ctrl` + `X`", tags: "windows editing" },
      { front: "Undo", back: "`Ctrl` + `Z`", tags: "windows editing" },
      { front: "Select everything", back: "`Ctrl` + `A`", tags: "windows editing" },
      { front: "Find on the page", back: "`Ctrl` + `F`", tags: "browser" },
      { front: "Switch between open windows", back: "`Alt` + `Tab`", tags: "windows" },
      { front: "Show the desktop", back: "`Win` + `D`", tags: "windows" },
      { front: "Lock the computer", back: "`Win` + `L`", tags: "windows" },
      { front: "Take a screenshot of part of the screen", back: "`Win` + `Shift` + `S`", tags: "windows" },
      { front: "Reopen the browser tab you just closed", back: "`Ctrl` + `Shift` + `T`", tags: "browser" },
      { front: "Jump to the browser's address bar", back: "`Ctrl` + `L`", tags: "browser" },
      { front: "In Mnemos, show the answer", back: "`Space`", tags: "mnemos" },
      { front: "In Mnemos, the keys {{c1::`1`}} to {{c2::`4`}} answer Again, Hard, Good and Easy.", tags: "mnemos" },
    ],
  },
];
