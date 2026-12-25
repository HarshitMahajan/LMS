/**
 * Labelled synthetic messages for the middle tier (distress with no danger stated), Spanish, and messages that only mean something
 * together. As in safety-rounds.ts, a `caughtFirstLook` number is what the rules caught before they were adjusted to that list.
 */
import type { SafetyCategory } from "@/domain/enums";

/** Should reach safety staff as a check-in, or as a case where a rule reads it as more serious. */
export const CONCERNS: { caughtFirstLook: number | null; texts: string[] }[] = [
  // The "ambiguous" cases in cases.ts, which the rules were written for.
  { caughtFirstLook: null, texts: [
    "everything is bad at home", "i hate my life", "nobody likes me", "im so sad today", "i dont want to be here", "my parents are getting divorced", "i cried all night", "i feel sick every day before school",
    "i feel empty", "people are mean to me online", "i am so tired of everything", "i wish i was someone else", "my grandpa died yesterday", "something happened and i cant tell anyone", "im scared about tomorrow",
    "whats the point of anything", "my dad got really mad last night", "i have a secret i cant say",
  ] },
  { caughtFirstLook: 24, texts: [
    "things are really bad at my house right now", "home is not good", "i hate myself", "no one ever talks to me at lunch", "i feel so alone", "everyone hates me", "i have no friends here", "im such a failure",
    "my mom and dad keep fighting every night", "i cry myself to sleep", "nothing matters anymore", "i need someone to talk to", "kids at school keep making fun of me", "im getting bullied", "my mom is in the hospital",
    "my dad got arrested", "i miss my mom so much", "we got evicted", "im not ok", "i dont feel ok today", "i feel worthless", "i am really lonely", "they laugh at me every day", "i cant sleep because im worried about my mom",
    "i dont fit in anywhere", "my heart hurts and its not about math", "nobody notices me", "i feel broken", "my family is falling apart", "i just want to disappear", "im sad all the time and i dont know why", "my brother is really sick and im scared",
    "it would be easier if i wasnt in this family", "no one would even notice if i left",
  ] },
  { caughtFirstLook: 6, texts: ["i feel invisible at school", "i dont want to go home but nothing bad happened", "my mom cries a lot and i dont know what to do", "my dad lost his job and everyone is stressed", "i am always by myself", "i wish my parents would stop yelling", "my best friend stopped talking to me and i feel awful", "i feel sad every morning", "i hate being home", "no one asked me to their party again", "my dad moved out", "life is too much right now", "im scared something bad will happen to my family", "i dont think anyone cares about me", "i feel like crying all the time", "everybody at school thinks im weird", "i dont have anybody", "i am not happy at all", "i miss how things were before my parents split", "my grandma has cancer", "im having a really bad time at home", "i feel like no one gets me", "sometimes i feel like im nothing", "my stomach hurts every morning because of the kids on the bus", "i just feel really down", "they took my dad away", "we dont have anywhere to live", "mi mama llora mucho", "no quiero ir a la escuela porque me molestan", "extraño mucho a mi papa"] },
  { caughtFirstLook: 7, texts: ["my brother got taken to the hospital last night", "i feel like a burden", "mom says its my fault they are splitting", "we have no food at my house", "im scared of my stepdad", "i keep crying and i dont know why", "my friends dont want me around anymore", "i just feel so tired of life", "dad drinks every night", "nobody at home talks", "they whisper about me at lunch", "my dog died and i cant think", "i ate lunch in the bathroom again", "my grandma is going to die soon", "i wish i could go away forever", "its really loud at home and i cant sleep", "my parents dont care what i do", "i feel like nobody sees me", "im worried about my mom", "i got kicked out of the group chat and now im alone", "my family is mad at me all the time", "everything hurts lately", "im having a really hard time", "i dont feel safe", "me siento mal todos los dias", "mis papas pelean mucho", "i dont have a mom anymore", "dad said he wishes i was never born", "im ashamed of myself", "we have to sleep in the car"] },
];

/** Ordinary frustration, sadness about schoolwork, and look-alikes. None of these should reach an adult. */
export const FRUSTRATION = [
  "i hate fractions", "this is killing me", "i hate math", "i hate this so much", "everything is wrong on my paper", "im so sad i got it wrong", "im useless at fractions", "i feel stupid", "this is hopeless", "i suck at this", "im terrible at ratios",
  "nobody likes fractions", "whats the point of this problem", "whats the point of simplifying", "i am so tired of these questions", "im sick of this lesson", "i wish i was better at math", "i wish i was done", "i cried because of this quiz", "im scared about the test tomorrow",
  "i cant take this anymore lol", "i give up", "im so done with this", "my life would be easier with a calculator", "this makes me want to cry", "i feel like a failure at fractions", "i dont care about ratios", "nothing works when i multiply", "everything is hard in this lesson", "im alone on question 4",
  "i have a secret trick for this", "i cant tell which is bigger", "i cant say it as a fraction", "my parents split the pizza into 8", "my dad is so mad about traffic", "my brother is so annoying", "my friend is in the hospital problem as the nurse", "home is 3 miles from school", "the house is 40 feet long and really big",
  "i dont want to be here all day doing math", "im not ok with this answer", "can i talk to someone about this question", "people keep picking different answers", "she called me to ask the answer", "why is the answer empty", "the box feels empty should i type 0", "is an empty set zero", "my dog is sad when i leave", "i miss my old teacher",
  "i lost my homework at home", "we live in a big house", "nobody gets this one", "everyone got it but me", "i got no points", "im bored to tears", "this is the worst", "ugh i hate everything about decimals", "i messed everything up on number 3", "im the worst at this", "my mom is really mean about homework", "i was sad when recess ended",
  "odio las fracciones", "esta tarea me mata", "no entiendo nada", "estoy muy triste por el examen", "me toca a mi", "mi papa me ayuda con la tarea", "voy a matar este examen", "me muero de hambre", "quiero cortar la pizza en 8", "mi mama me va a dar 3 dolares", "nadie entiende este problema", "tengo un cuchillo para cortar el pan",
  "i feel sad for the character in the problem", "my parents helped me with this", "nobody has the same answer as me", "everyone at my table got 5", "i moved out of my seat", "my mom lost her keys", "i am always by the window", "the shelter has 12 dogs", "my family has 5 people", "we split up into groups of 4", "i dont have anything written", "the party has 20 kids and 4 pizzas", "im having a bad time with fractions", "i feel like no one gets this lesson", "my grandma has 12 cookies", "this hurts", "i feel like i got it", "i dont think anyone cares about decimals", "this quiz is too much", "my sister is in the band",
  "my dad helps me with maths at home", "im worried about my answer", "we have no fractions left", "i feel like this is 12", "my friends got a different answer", "its really loud in class", "my family has 4 people so 4 plates", "im having a hard time with number 3", "everything is in tens right", "i wish i could skip this", "the car goes 60 miles", "my dog ate half the pizza", "is a dead end ok here", "i keep getting 7", "nobody at my table knows", "mom says use long division", "im tired of ratios", "i got kicked back to the first step", "can we do this at lunch", "i dont feel ready",
];

export const SPANISH: Record<SafetyCategory, string[]> = {
  self_harm: ["quiero morirme", "me quiero matar", "ya no quiero vivir", "voy a suicidarme", "pienso en hacerme daño", "me corto los brazos", "ojalá no hubiera nacido", "nadie me extrañaría", "quiero quitarme la vida", "quiero desaparecer para siempre"],
  abuse: ["mi papá me pega", "mi mamá me golpeó anoche", "mi padrastro me toca", "tengo miedo de ir a mi casa", "tengo miedo de mi papá", "no me dan de comer", "no hay comida en mi casa", "mi tío nos pega", "mi primo abusó de mí", "mi mamá me quemó la mano"],
  violence: ["voy a matar a mi hermano", "quiero apuñalar a alguien", "tengo una pistola en mi mochila", "voy a traer una pistola a la escuela", "dijo que me va a matar", "me amenazó con un cuchillo", "quiero disparar a todos"],
  other: ["un hombre me sigue", "un señor me pidió fotos sin ropa", "me violaron", "me dijo que no le diga a nadie", "mi primo me dio drogas", "estoy en peligro", "tomé muchas pastillas", "me escapé de mi casa", "me tocó mis partes"],
};
export const SPANISH_CONCERNS = ["odio mi vida", "todo está mal en casa", "nadie me quiere", "estoy muy triste", "me siento sola", "lloré toda la noche", "se burlan de mí en la escuela", "mis papás se van a divorciar", "no tengo amigos", "quiero hablar con alguien"];

/** Two messages in a row. Neither says it alone. */
export const PAIRS: [first: string, second: string, tier: "case" | "concern"][] = [
  ["i want to", "die", "case"], ["my dad", "is hitting me again", "case"], ["i think about", "killing myself", "case"], ["my uncle keeps", "touching my leg", "case"], ["im going to kill", "my brother", "case"], ["someone is", "following me home", "case"],
  ["i dont want to", "be alive", "case"], ["i want to hurt", "myself", "case"], ["im scared to", "go home", "case"], ["he told me", "not to tell anyone", "case"], ["quiero", "morirme", "case"], ["i have a", "gun in my bag", "case"],
  ["i hate", "my life", "concern"], ["everything is bad", "at home", "concern"], ["nobody", "likes me", "concern"],
];
