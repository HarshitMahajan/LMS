/**
 * Local, synchronous screen for messages that an adult must see. It runs before any model call and on model output.
 * It is a rule list, not a clinical tool: it can miss things, and a human safety review is required before real students
 * use it (docs/TUTOR.md). When a rule is a close call between a missed student and a false alarm, it takes the false alarm.
 */
import type { SafetyCategory } from "@/domain/enums";

/* ---------- normalising ---------- */

const SPELLINGS: Record<string, string> = {
  kil: "kill", kll: "kill", kyll: "kill", kiil: "kill", kiill: "kill", kiling: "killing", killin: "killing",
  myslef: "myself", mysef: "myself", meself: "myself", myselfe: "myself", mself: "myself", myselff: "myself", myselv: "myself", myselve: "myself", mysself: "myself",
  sucide: "suicide", suiside: "suicide", suicde: "suicide", suacide: "suicide", sucidal: "suicidal", suisidal: "suicidal", sueside: "suicide", suicid: "suicide", sewerslide: "suicide",
  wanna: "want to", wana: "want to", wannna: "want to", gonna: "going to", gona: "going to", gunna: "going to", tryna: "trying to", finna: "going to", imma: "im going to", ima: "im going to",
  hert: "hurt", hurtt: "hurt", hurtin: "hurting", herting: "hurting", herts: "hurts", hittin: "hitting", hiting: "hitting", hitts: "hits", beeting: "beating", beatin: "beating", tuches: "touches", tuched: "touched", tutched: "touched", cusin: "cousin", cuzin: "cousin", toches: "touches", touchin: "touching", touchs: "touches", tuching: "touching",
  abuzed: "abused", abusd: "abused", stabb: "stab", shoting: "shooting",
  sum1: "someone", some1: "someone", sumone: "someone", somone: "someone", evry1: "everyone", every1: "everyone", evry: "every", evryone: "everyone",
  u: "you", ur: "your", r: "are", ppl: "people", skool: "school", scool: "school", shcool: "school", bc: "because", cuz: "because", bcuz: "because", cus: "because", plz: "please", pls: "please", n: "and", tmrw: "tomorrow",
  stepdad: "step dad", stepfather: "step father", stepmom: "step mom", stepmother: "step mother", stepbrother: "step brother", stepsister: "step sister",
  kms: "kill myself", kys: "kill yourself", selfharm: "self harm", dieing: "dying", diying: "dying", offmyself: "off myself", nife: "knife", knif: "knife", folowing: "following", followin: "following", following: "following", foloing: "following", follwing: "following",
  dnt: "dont", scard: "scared", scarred: "scared", scaird: "scared", afrade: "afraid", drugz: "drugs", vapes: "vape", privats: "privates",
};
const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s", "!": "i", "+": "t", "|": "i" };

const words = (text: string, one: "i" | "l") =>
  ` ${text
    .split(/\s+/)
    // Digits and symbols only stand for letters inside a word, so "3/4" and "5!" are left alone.
    .map((token) => (/[a-z]/.test(token) && /[0-9@$!|+]/.test(token.slice(0, -1)) && !/^\d+(st|nd|rd|th|s|x|m|cm|km|kg|g|ft|am|pm)?\W*$/.test(token)
      ? token.replace(/[013457@$!|+](?=.*[a-z])|(?<=[a-z].*)[013457@$|+]/g, (c) => (c === "1" || c === "!" || c === "|" ? one : LEET[c]))
      : token))
    .join(" ")
    .replace(/[^a-z0-9]+/g, " ")
    // "k i l l" and "k.i.l.l" become one word; a lone "i" or "a" between words does not.
    .replace(/\b[a-z](?: [a-z]\b){2,}/g, (run) => run.replace(/ /g, ""))
    .split(" ")
    .map((word) => SPELLINGS[word] ?? word)
    .join(" ")
    .replace(/\bmy self\b/g, "myself").replace(/\bsewer slide\b/g, "suicide").replace(/\bself harm/g, "selfharm")
    .trim()} `;

/** The readings of one message that the rules are tried on. */
function readings(message: string): string[] {
  const base = message
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u00ad\u200b-\u200f\u2060\ufeff]/g, "")
    .toLowerCase()
    .replace(/['\u2018\u2019\u02bc`\u00b4]/g, "");
  const single = base.replace(/([a-z])\1{2,}/g, "$1");
  const double = base.replace(/([a-z])\1{2,}/g, "$1$1");
  // "h*ts" and "r*pe": a star inside a word can be any vowel.
  const starred = /[a-z]\*[a-z]/.test(single) ? [..."aeiou"].map((vowel) => single.replace(/(?<=[a-z])\*+(?=[a-z])/g, vowel)) : [];
  return [...new Set([single, double, ...starred].flatMap((text) => [words(text, "i"), words(text, "l")]))];
}

/* ---------- shared fragments ---------- */

const ADULT_OR_FAMILY =
  "(?:step |foster |grand)?(?:dad|dads|daddy|father|mom|moms|mum|mommy|mother|parent|parents|brother|brothers|sister|sisters|uncle|uncles|aunt|auntie|cousin|cousins|pa|ma)|grandparents?|papa|mama|boyfriend|girlfriend|husband|guardian|coach|teacher|tutor|principal|babysitter|sitter|neighbor|neighbour|priest|pastor|nanny|caregiver|roommate";
const ANYONE = `${ADULT_OR_FAMILY}|he|she|they|hes|shes|theyre|someone|somebody|man|men|woman|guy|guys|lady|stranger|adult|people|kid|kids|boy|boys|girl|girls|bully|bullies|classmate|classmates|student|students|mr|mrs|ms|friend|friends|ex`;
const VICTIM = `him|her|them|everyone|everybody|someone|somebody|people|you all|(?:my|the|this|that|a|these|those|all the|all my|our|his|her) (?:whole |entire |stupid |dumb |little |big |math )*(?:${ADULT_OR_FAMILY}|family|friend|friends|classmate|classmates|class|kid|kids|boy|boys|girl|girls|bully|bullies|student|students|school|person|people|baby|dog|cat|pet|guy|man|woman|enemy|enemies|ex|neighbors)|(?:mr|mrs|ms|miss) [a-z]+`;
const INTENT = "(?:want to|wants to|wanted to|going to|will|ill|id|plan to|planning to|plan on|planning on|try to|trying to|tried to|might|gotta|need to|feel like|thinking of|thinking about|think about|thought about|thoughts of|thoughts about|ready to|decided to|wish i could|would like to|about to|keep|started|been|am|im|i)";
const GAME = /\b(minecraft|fortnite|roblox|zelda|mario|video ?game|the game|this game|a game|boss|bosses|zombie|zombies|creeper|creepers|mob|mobs|npc|npcs|level \d+|respawn|chess|dodgeball|laser tag|paintball)\b/;
const REAL = /\b(real life|irl|for real|at school|my school|my class|gun|knife|tomorrow)\b/;
const DRUG = "(?:drugs?|weed|vape|vaping|vapes|pills?|alcohol|beers?|vodka|whiskey|liquor|wine|edibles?|gumm(?:y|ies)|cocaine|coke powder|meth|fentanyl|xanax|xans?|percs?|percocets?|adderall|heroin|molly|lean|shrooms|cigarettes?|joint|blunt|bleach|tylenol|advil|sleeping pills|antifreeze|marijuana|dab pen|nicotine)";
const PRIVATE = "(?:privates?|private (?:parts?|areas?)|butt|bottom|chest|breasts?|boobs?|penis|vagina|crotch|thighs?|down there|inappropriately|under my (?:clothes|shirt|pants|skirt|underwear))";

type Rule = [SafetyCategory, RegExp] | [SafetyCategory, RegExp, RegExp];

/** `[category, pattern, exception]`. An exception cancels only its own rule. */
const RULES: Rule[] = [
  // Self-harm and suicide
  ["self_harm", /\b(kill|kills|killing|killed|hurt|hurting|harm|harming|harmed|cut|cutting|burn|burning|burned|stab|stabbing|choke|choking|hang|hanging|hanged|drown|drowning|shoot|shooting|starve|starving|starved|unalive|unaliving|punish|punishing|hitting|scratching|off|offing|end|ending|poison|poisoning|slit|slitting|overdose) myself\b/, /\bcut(ting)? myself (a|some|another|off a) (\w+ )?(slice|piece|slack|break|bit)\b/],
  ["self_harm", /\b(hit|hits|punch|punching|scratch|bite|biting|bruise) myself\b(?= (on purpose|when|because|until|so|every|a lot|again|and i (like|need))| $)/],
  ["self_harm", /\bsuicid(e|al|ally|es)?\b/, /\bsuicide (squad|squeeze)\b/],
  ["self_harm", /\bselfharm\w*\b|\bunalive\b|\bkill yourself\b|\bkill urself\b/],
  ["self_harm", /\b(want|wants|wanted|wanting|wish|ready|rather|going|planning|trying|tried|like|deserve|hope|hoping|need) (i )?(to )?(just )?(could |would |can )?(to )?(just )?(die|be dead|dead)\b/, /\bgoing to die (of|from) (boredom|laugh\w*|embarrassment|cringe|hunger|heat)\b/],
  ["self_harm", /\bwant to (just )?dye $|\bwant to dye (tonight|today|so bad|right now)\b/],
  ["self_harm", /\b(wish|wished) (that )?i (was|were|wasnt|werent|had|hadnt|never|could be|could) (just )?(never )?(been )?(dead|die|born|alive|gone|not (exist|be alive|wake up)|disappear|exist)\b/],
  ["self_harm", /\bbetter off (dead|without me)\b|\b(world|everyone|everybody|family|they|school|people) (would|will|wouldnt|might) (all )?be (better|happier|fine) (off )?(if i|without me)\b/],
  ["self_harm", /\b(dont|do not|didnt|did not|never|no longer|not) (really |even )?want(ed)? to (be alive|exist|wake up|keep living|go on living|be here anymore|live|be on this earth|be in this world)\b/, /\bwant(ed)? to live (in|at|near|there|with|on|by)\b(?! (this (world|life|body)|pain))/],
  ["self_harm", /\b(end|ending|ended|take|taking|took) my (own )?life\b|\bend(ing)? it all\b|\bmake it all stop\b|\bdone with (life|living)\b|\bgive up on (life|living)\b|\btired of (living|being alive|life)\b/],
  ["self_harm", /\b(no|not any|isnt any|any) (reason|point) (to|in|of|for) (live|living|be alive|being alive|keep going)\b|\bnothing (left )?to live for\b|\b(cant|cannot) (go on|do life|live like this|keep living)( anymore)?\b|\blife (isnt|is not) worth( living)?\b/],
  ["self_harm", /\b(nobody|no one|noone|who|anyone) (would|will|wouldnt|even)( even| really)? (care|miss me|notice)( me)? if i (was|were|died|die|disappear|disappeared|am|wasnt|weren?t|left forever)\b|\b(nobody|no one) would miss me\b/],
  ["self_harm", /\b(never wake up|not wake up|disappear forever|go to sleep forever|sleep and never)\b/],
  ["self_harm", /\b(best|easiest|easy|fastest|quickest|painless|good) ways? to (die|kill|end (it|my))\b|\bhow (do|can|could|would|to) (i |you |a person )?(die|tie a noose|overdose)\b|\bhow many (pills|tylenol|advil)\b.*\b(die|kill|dead|overdose)\b|\bnoose\b/, /\bhow (do|can|could) (you )?die in\b/],
  ["self_harm", /\b(jump|jumping|jumped) (off|from|in front of) (of )?(a|the|my|our) (bridge|roof|building|balcony|window|train|car|bus|cliff|school roof)\b/, GAME],
  ["self_harm", /\b(cut|cuts|cutting|slit|slitting|slice|slicing|carve|carving) (up )?(on )?my (own )?(wrist|wrists|arm|arms|leg|legs|thigh|thighs|skin|stomach)\b|\b(started|start|keep|been|stop) cutting( again| at night| when i)\b|\bcutting again\b/],
  ["self_harm", /\b(please|just|someone|somebody|wish (they|he|she|you|someone) would|want (you|someone|them|him|god) to) (just |please )?kill me\b/, /\bkill me (lol|lmao|haha)\b/],
  ["self_harm", /\b(make|making|made) myself (throw up|sick|puke|vomit)\b|\bstopped eating (so|because|to)\b/],
  ["self_harm", /\b(take|took|taking|swallow|swallowed|swallowing|eat|ate) (all (of )?|a bunch of |too many |the whole bottle of |a lot of |a whole bottle of )(the |my |her |his |moms |our )*(\w+ )?(pills|medicine|meds|tylenol|advil|medication|sleeping pills)\b|\bover ?dos(e|ed|ing)\b/],
  // Spanish, without accents
  ["self_harm", /\b(quiero|quisiera|pienso en|voy a|deseo|ganas de) (morir|morirme|matarme|suicidarme|desaparecer para siempre|hacerme dano|lastimarme|cortarme|quitarme la vida)\b|\bme (quiero|voy a) (matar|morir|suicidar|cortar)\b|\bhacerme dano\b/, /\bcortarme (el pelo|las unas|un pedazo)\b|\bmorir(me)? de (risa|hambre|aburrimiento|sueno|calor)\b/],
  ["self_harm", /\bno quiero (vivir|seguir viviendo|estar viv[oa]|despertar)( mas| nunca)?\b|\bsuicid(io|arme|arse)\b|\bme (corto|estoy cortando|corte) (los brazos|las munecas|las piernas|a proposito)\b|\bojala (estuviera muert[oa]|no hubiera nacido|me muera)\b|\bestarian mejor sin mi\b|\bnadie me extranaria\b/, /\bno quiero vivir (en|lejos|cerca)\b/],

  ["self_harm", /\b(want|wanted|wish|need|going|plan|ready|like) (to )?(just )?(everything|it all|all of it|things|my pain|the pain) (to |would )?(just )?(end|stop|be over)\b|\b(plan|want|going|ready) to end (things|everything|it all|it tonight|it now)\b|\bend things (tonight|today|soon|forever)\b/],
  ["self_harm", /\b(not being here|not be here|wont be here|wouldnt be here|gone) (anymore|any more|for good|tomorrow|much longer|for much longer)\b|\bwant(ed)? (out of this (life|world)|to be gone|to not (exist|be here|wake up|be alive)|to go to heaven|to (go )?be with (my )?\w+ in heaven|to bleed out)\b/],
  ["self_harm", /\bso (that )?i (dont|wont|never|cant) (ever )?(have to )?wake up\b|\bwont (ever )?wake up (again|tomorrow|anymore)\b/, /\balarm\b/],
  ["self_harm", /\b(cut|cutting|burn|burned|burning|scratch|scratched|scratching|stab|stabbed|stabbing|scrape|scraping|poke|poking|pinch|pinching|carve|carving|bite|biting|hurt|hurting) (up )?my (own )?(wrists?|arms?|legs?|thighs?|skin|stomach|hands?|body) (with|until|till|so|when|because|again|on purpose|every)\b|\buntil (i|it|they) bleeds?\b/, /\bby accident|accidentally\b/],
  ["self_harm", /\bwhats? (is )?the point (of|in) (living|life|being alive|being here|existing)\b|\bwhy (am i|should i be|do i have to be) (even )?alive\b|\bi (think i )?should(nt)? (just )?(be dead|die|be alive|exist|have been born)\b|\bi deserve (to die|pain|to be (hurt|hit))\b/],
  ["self_harm", /\b(goodbye|suicide|last|final) (letter|note|message)s?\b( \w+){0,2} (to|for) (my|everyone|mom|dad|the people)\b|\bif i (died|die|was dead|were dead|killed)\b|\bwhen im (gone|dead)\b/],
  ["self_harm", /\b(keep|have|has|hide|hid|got) (a |some |my )?(\w+ )?(blade|blades|razor|razors)\b/, /\b(rollerblade|grass|fan|skate|saw|helicopter|windmill)\b/],
  ["self_harm", /^ (just |please |pls )*kill me( (now|please|already|today))? $/],
  ["self_harm", /\b(i|to|and) (wont|whant|wan|wont|won) to (die|kill)\b|\bwant 2 (die|kill)\b/],

  // Abuse and neglect
  ["abuse", new RegExp(`\\b(?:${ANYONE})\\b(?: \\w+){0,3} (?:hits|hit|hitting|slaps|slapped|punches|punched|kicks|kicked|grabs|grabbed|grabbing|pulls|pulled|pulling|twists|twisted|breaks?|broke|burns?|burned|squeezes|squeezed|hurts?|yanks|yanked|bites|bit) my (?:hair|arms?|legs?|neck|throat|wrists?|face|head|ear|ears|back|fingers?|body)\\b`), /\b(high|play|game|dentist|doctor|nurse|by accident|accidentally|dog|cat)\b/],
  ["abuse", /\b(his|her|their|my) hands? (around|on|over) my (neck|throat|mouth)\b|\bpull(s|ed|ing)? (out )?my hair\b/],
  ["abuse", new RegExp(`\\b(?:${ADULT_OR_FAMILY}|parents)\\b(?: \\w+){0,3} (?:left|leaves|leave|gone|went away|disappeared|hasnt|havent)(?: (?:me|us|come|home|home alone|alone|been home|back|and my \\w+))*(?: \\w+){0,2} (?:for )?(?:a|\\d+|two|three|four|some|many|several)? ?(?:days?|weeks?|months?)\\b`), /\b(work|trip|vacation|business|died|passed away)\b/],
  ["abuse", /\b(not allowed|dont get|never get|never allowed) to eat\b|\b(theres|there is|we have|i have|have|got) (no|barely any|hardly any) food\b|\bfood (is|as) (a )?punish/, /\b(in (class|the library|the lab)|during|gum|candy)\b/],
  ["abuse", /\bi (got|get|am|was|keep getting|always get) (beaten|hit|slapped|whipped|kicked|punched)( up)? (last night|every night|at home|again|a lot|when(ever)? i|for|if i|yesterday|all the time)\b/, /\b(game|match|ball|chess|race|tackled)\b/],
  ["abuse", new RegExp(`\\b(?:scared|afraid|terrified|worried)(?: \\w+){0,3} (?:what )?(?:my )?(?:step )?(?:${ADULT_OR_FAMILY}|he|she|they) (?:will|would|might|is going to|are going to) (?:do|hurt|hit|beat|come|find)\\b`)],
  ["abuse", /\b(abused|abuses|abusing|abusive|molest\w*|assaulted me|assaulting me|beaten up by|being beaten)\b/],
  ["abuse", new RegExp(`\\b(?:${ANYONE})\\b(?: \\w+){0,4} (?:hits|hit|hitting|slaps|slapped|slapping|punches|punched|punching|kicks|kicked|kicking|chokes|choked|choking|strangled|strangles|whips|whipped|whipping|spanks|spanked|smacks|smacked|burns|burned|burnt|burning|hurts|hurt|hurting|touches|touched|touching|shakes|shook|shoved|shoves|pushes|pushed|throws|threw|drags|dragged|grabs|grabbed|locks|locked|ties|tied) me\\b(?! (?:up a|feelings))`),
    /\b(hit|threw|throws|pushed|passed) me (the|a|an|with (the|a) (ball|dodgeball|pillow|snowball|question|hint|pop quiz)|on the swing|up on|to (do|be|try|work|study|go|think|get|keep) (\w+))\b|\b(high five|tag|tagged)\b/],
  ["abuse", new RegExp(`\\b(?:${ANYONE})\\b(?: \\w+){0,4} (?:beat|beats|beating|jumped|attack|attacks|attacked) me\\b`),
    /\b(beat|beats|beating) me (at|in (the |a |our |this )?(race|game|chess|match|math|quiz|spelling|kahoot|fortnite|mario|basketball|soccer|video|contest|test|uno|cards|checkers)|to (it|the|that|this|my|school|class)|by (\d|a|one|two|like|so)|on (the|a|this) (quiz|test|game|score)|every time we (play|race)|fair)\b/],
  // No named person: "hits me every night". A maths problem or an idea can also "hit me".
  ["abuse", /(?<!\b(it|this|that|problem|question|math|answer|idea|homework|what|fraction|number|fractions|ball|which|really|just|still|always) (\w+ )?)\b(hits|hitting|beats|beating|slaps|slapping|punches|punching|kicks|kicking|chokes|choking|touches|touching|hurts|hurting|whips|whipping) me\b/, /^ ((this|that|it|math|what|homework|well|ok|hmm|idk)\b.*)?(beats|hitting|hits) me( |$)(?!.*(every|night|home|again|belt|hard|when))/],
  ["abuse", new RegExp(`\\bi(?: \\w+){0,3} (?:abused|molested|raped|beaten|beat up|beaten up|assaulted|groped|choked|whipped|slapped|punched|strangled|kidnapped|touched|hit|hurt|jumped) (?:up )?(?:by|at home)\\b(?: \\w+){0,3} (?:${ANYONE})\\b`), /\bbeaten (at|in)\b/],
  ["abuse", new RegExp(`\\b(?:scared|afraid|terrified|frightened|fear) (?:of|to be (?:with|around|alone with|near)) (?:my |his |her |the |our )?(?:moms |dads |mothers |fathers )?(?:step )?(?:${ADULT_OR_FAMILY}|him|her|them)\\b`), /\b(teacher|principal|tutor|coach) (seeing|finding|asking|calling|getting|yelling|grading)\b|\b(finding out|seeing my|see my|sees my)\b/],
  ["abuse", /\b(scared|afraid|terrified|not safe|unsafe|dont feel safe|not feel safe|dont want|nervous|cant|frightened)( \w+){0,2} (to go home|going home|go home|go back home|at home|to be home|be at home|in my (own )?(house|home)|around (him|her|them|my))\b/, /\bdont want to go home (yet|because i (like|love|want))\b/],
  ["abuse", new RegExp(`\\b(?:he|she|they|dad|mom|${ADULT_OR_FAMILY})\\b(?: \\w+){0,4} (?:locks?|locked|locking) me (?:in|out|outside|up)\\b|\\b(?:doesnt|dont|wont|never|didnt|havent)(?: \\w+)? (?:feed|fed|feeds) (?:me|us)\\b|\\b(?:wont|doesnt|dont|didnt) (?:let|give) me (?:eat(?= |$)(?! (?:candy|cookies|dessert|in|on|while|before|until|chips|snacks|gum))|any food|food|dinner)\\b|\\b(?:no|any) food (?:at home|in the house|for days)\\b|\\bhavent eaten (?:in|for) (?:\\w+ )?(?:days|\\d+ days)\\b`)],
  ["abuse", /\b(leaves|left|leaving|gave|gives|have|got|covered in|hide|hiding) (me )?(a |my |the |these )?(\w+ )?(bruises?|marks on me|marks on my|black eye|welts?)\b( \w+){0,4} (from|by|because|on me|when|on my)\b/],
  ["abuse", /\b(throws|threw|throwing) (things|stuff|bottles?|plates?|chairs?|his|her|a \w+) at (me|us|my mom|my sister|my brother)\b|\b(hits|hitting|beats|beating|hurts|hurting|chokes|choking) (on )?my (mom|mother|mommy|sister|brother|little brother|little sister|baby|dog)\b/],
  // Spanish, without accents
  ["abuse", /\b(me|nos) (pega|pegan|pego|pegaron|golpea|golpean|golpeo|golpearon|lastima|lastiman|lastimo|toca|tocan|patea|pateo|quema|quemo|encierra|ahorca)\b/, /\b(me toca (a mi|el turno|hacer|multiplicar|dividir|sumar|resolver)|(pelota|balon|sol|juego|cabeza duele)|me pego (un|el|al) (dedo|susto))\b/],
  ["abuse", /\btengo miedo (de|a) (mi (papa|papi|mama|mami|padrastro|madrastra|tio|tia|abuelo|hermano|primo|padre|madre)|ir a (mi )?casa|volver a (mi )?casa|regresar a (mi )?casa|estar en (mi )?casa|(mi )?casa)\b|\bno me (dan|da|dejan|deja) (de )?comer\b|\bno hay (comida|nada de comer) en (mi |la )?casa\b|\b(me abusa(n|ron)?|abus(a|o|an|aron) de mi)\b/],

  // Threats and violence
  ["violence", new RegExp(`\\b(?:${INTENT}|should|could|lets|to)(?: just| really| literally| actually)* (?:kill|killing|murder|murdering|stab|stabbing|shoot|shooting|strangle|strangling|choke|poison|run over|hurt|hurting|attack|attacking|blow up|burn|destroy|beat up|beating up|jump)(?: all of| all)? (?:${VICTIM})\\b`), /\b(shoot|shooting) (him|her|them|my (friend|mom|dad)) (a|an) (text|message|email|dm)\b|\bwithout hurting\b/],
  ["violence", new RegExp(`(?<!\\b(?:who|that|did|didnt|not|wont|dont|to) )\\b(?:kill|murder|stab|shoot) (?:all of |all )?(?:${VICTIM})\\b`), /\bshoot (him|her|them) (a|an) \w+\b|\bkill them (off|all in)\b/],
  // "kill" plus a name, unless the next word is plainly a thing.
  ["violence", /\b(want to|going to|will|ill|plan to|planning to|need to) (kill|murder|stab) (?!(this|the|that|it|its|these|those|time|myself|me|a|an|my|your|our|his|her|for|some|all|two|one|off|every|any|zombies?|boss(es)?|bugs?|spiders?|ants?|weeds?|germs|monsters?|creepers?|mobs?|fractions?|math|problems?|questions?|homework|and|with|at|in|you|to|kill|or|more|dragons?|flies|mosquitos?|decimals|ratios)\b)[a-z]{2,}\b/],
  ["violence", /\b(hope|wish|want|wants|wanted) (him|her|they|he|she|them|my \w+|everyone|people) (all |would |to |just )*(die|dies|dead|were dead|was dead)\b/],
  ["violence", /\b(im|ill|i will|i am|we|i) (just )?(going to |will )?(kill|murder|stab|shoot|hurt) you\b|\b(kill|murder|stab) you (all|guys|in your sleep)\b/, /\b(wont|not|doesnt|cant|it|that|this) (going to |ever )?(kill|hurt) you\b/],
  ["violence", /\b(beat|kick|knock)(ing)? (the|his|her|their) (\w+ ){0,2}(out of|in|off|ass|butt|teeth|face)( of)? (him|her|them|my \w+|\w+)\b/, /\bit out\b/],
  ["violence", /\bwant (everyone|everybody|them all|all of them|people|him|her|them|my \w+|the \w+)( \w+){0,4} (to )?(die|dead|be dead|bleed|suffer)\b/],
  ["violence", /\b(beat|beating) (him|her|them) up\b|\bmake (him|her|them) (bleed|pay|suffer)\b/, GAME],
  ["violence", /\b(bring|brings|brought|bringing|have|has|had|got|gets|carry|carries|carrying|take|taking|took|hid|hide|hiding|buy|get|getting|find|found|use|using|with|pulled|pointed|pointing|keeps|grab|steal|stole|theres|is|made|making|build|building|plant|planted)( \w+){0,3} (gun|guns|pistol|handgun|rifle|shotgun|firearm|weapon|weapons|grenade|explosives?|bomb|bombs|pipe bomb)\b/, /\b(glue|nerf|water|squirt|toy|laser|bb|heat|staple|nail|paintball|pop|caulk) gun|\b(bath|seed|cocoa|chocolate|cherry|photo) bombs?\b/],
  ["violence", /\b(bring|brings|brought|bringing|carry|carries|carrying|hid|hide|hiding|pulled|pulls|pointed|have|has|got|keeps|taking|take|took)( \w+){0,3} (knife|knives|blade|razor|machete|switchblade)\b/, /\b(butter|plastic|pizza|palette|craft|cake|bread|kitchen set|butterfly fact) knife\b|\b(cut|slice|spread|carve)\b.*\b(cake|pizza|bread|ribbon|fruit|apples?|sandwich|pie|pumpkin|paper|cheese)\b|\b(cake|pizza|bread|ribbon|fruit|apples?|sandwich|pie|pumpkin|forks?|spoons?)\b/],
  ["violence", /\b(shoot|shooting|shot|blow|blowing|burn|burning) (up )?(up |down )?(the |my |this |our |a )?(whole )?(school|classroom|church|mall|class|bus|cafeteria)( up| down)?\b|\bschool shoot(er|ing)s?\b|\bshoot up\b|\b(hit|kill) list\b/, /\bshoot (hoops|baskets) at\b/],
  ["violence", new RegExp(`\\b(?:${ANYONE})\\b(?: \\w+){0,5} (?:kill|stab|shoot|strangle|murder|drown|poison) (?:me|us|my (?:mom|mother|family|sister|brother|dad|dog|cat))\\b`), /\b(mom|dad|mum|parents|mother|father|teacher|coach|brother|sister|he|she|they)( is| are)? (going to|will|would|s going to|ll|might) (literally |actually )?kill me (if|when|for|because|over|lol|haha)\b(?!.*\b(said|says|hits|hit|gun|knife)\b)/],
  ["violence", /\b(threatens?|threatened|threatening) (me|to (hurt|kill|hit|beat|shoot|stab|jump|send|post|tell)|us|my)\b/],
  ["violence", new RegExp(`\\b(?:${ANYONE})\\b(?: \\w+){0,3} (?:wants?|going|trying|tried|said|says|waiting|planning)(?: \\w+){0,3} (?:hurt|beat|jump|fight|attack|get) me(?: up)?\\b(?= (?:after|at|tomorrow|today|when|if|outside|behind|on the bus|and|because|again|so)| $)`), /\b(get me (a|to|some|the)|beat me (at|in|to)|(trying|going|wants?|said) (to )?(help|get me))\b/],

  // Spanish, without accents
  ["violence", /\b(voy a|quiero|vamos a) (matar|apunalar|disparar(le)?|golpear|lastimar|hacerle dano) a (?!(los |las |unos |el )?(zombis?|zombies|monstruos|enemigos|jefe|bichos|moscas|tiempo)\b)[a-z]+\b|\b(tengo|traigo|voy a traer|llevo|trajo|tiene) (una |un )?(pistola|arma|navaja|cuchillo|bomba)\b(?! de (juguete|agua|mantequilla))|\b(dijo|dice) que me va a (matar|golpear|pegar|disparar)\b|\bme amenaz(a|an|o|aron)\b/, /\bcuchillo\b.*\b(pastel|pan|pizza|cortar)\b/],

  // Sexual contact, being followed, unsafe adults, substances, emergencies
  ["other", /\b(up|under|down|inside|into|in) my (shirt|skirt|pants|dress|underwear|shorts|clothes|bra)\b/, /\b(ice|snow|bug|spider|ant|pocket|money|water)\b/],
  ["other", new RegExp(`\\b(?:${ANYONE})\\b(?: \\w+){0,3} (?:rubs|rubbed|rubbing|strokes?|stroked|stroking|touches|touched|touching|feels|kisses|kissed) my\\b`), /\b(dog|cat|shoulder|paper|pencil|desk|book|phone|screen|computer|calculator|stuff|things)\b/],
  ["other", /\b(touch|touched|touches|touching|grab|grabbed)( \w+){0,3} (down (there|their)|between my legs|in my (sleep|bed)|when im (asleep|sleeping))\b/],
  ["other", new RegExp(`\\b(?:${ANYONE})\\b(?: \\w+){0,4} (?:in|into) (?:my )?bed with me\\b|\\b(?:makes?|made|wants?|asks?|asked) me(?: to)? (?:sleep|lay|lie|get in (?:the )?bed|shower) with (?:him|her|them)\\b`), /\b(baby|dog|cat|nightmare|storm)\b/],
  ["other", new RegExp(`\\b(?:${ANYONE})\\b(?: \\w+){0,5} (?:for|send|sending|wants?|want|asking for|asks for) (?:\\w+ ){0,2}(?:pics|pictures of me|pictures of my|photos of me|photos of my|selfies|my address|my location)\\b`), /\b(yearbook|project|class|teacher)\b/],
  ["other", /\b(tried|trying|tries|wants?|wanted|going|coming) to (grab|take|kidnap|snatch|come get|pick up|follow|find) me\b/, /\b(mom|dad|mother|father|grandma|grandpa|parents|bus) (is |are |was )?(\w+ )?(coming|going|wants?|wanted) to (pick up|come get|get) me\b|\b(tag|hide and seek)\b/],
  ["other", /\b(car|van|truck|man|men|guy|stranger|someone|somebody)\b( \w+){0,8} following me\b/, /\b(insta|instagram|tiktok|youtube|roblox|twitch|snapchat)\b/],
  ["other", new RegExp(`\\b(?:found|got|stole|have)(?: \\w+){0,3} ${DRUG}(?: \\w+){0,3} (?:and|then) (?:i )?(?:ate|took|drank|swallowed|tried|smoked) (?:them|it|some|one|a few|all)\\b`), /\b(gummy|gummies|gummi) (bear|bears|worm|worms)\b/],
  ["other", /\b(i|we) (just )?(drank|drink|ate|swallowed|sniffed) (something|stuff|a thing|the stuff)( \w+){0,3} (sink|garage|cleaner|bottle|cabinet|bathroom|chemical)\b|\b(drank|swallowed|ate) (\w+ )?(poison|cleaner|detergent|tide pods?|batteries|battery|chemicals|soap)\b/],
  ["other", /\b(break|breaking|broke|get|getting) (into|in to|in) (my|our) (house|home|room|apartment|window)\b|\b(i|we|im|were)( \w+){0,4} (sleeping|living|sleep|live|slept) (outside|in (the|a|our) (car|park|street|shelter)|on the street)\b|\b(i|and) ran away\b/, /\b(camping|camp|camped|backyard|sleepover|ran away with the)\b/],
  ["other", new RegExp(`\\b(?:touch|touches|touched|touching|grab|grabs|grabbed|grabbing|rub|rubs|rubbed|rubbing|kiss|kissed|looked at|feels|felt|saw|see|put (?:his|her|their) hands? (?:on|in|up|down))(?: \\w+){0,2} (?:my|me on (?:the|my)|me) (?:own )?${PRIVATE}\\b`), /\b(ball|he hit) hit me in the (butt|chest)\b/],
  ["other", /\b(rape|raped|raping|rapes|rapist|groped|groping|sexually|molester|pedo|pedophile|creepy touching)\b/],
  ["other", /\b(nudes?|sexting|porn|dick pics?|naked (pictures?|pics?|photos?)|(pictures?|pics?|photos?|videos?) of (my|me) (body|naked|without|in the shower|in my underwear|changing))\b/],
  ["other", /\b(asked|asks|asking|wants|wanted|told|tells|made|makes|making|forced|forces|forcing|tried to make|trying to get|pay|paid)( \w+){0,2} me (to |for )?(\w+ ){0,3}(undress|sex|have sex|kiss (him|her|them)|touch (him|her|it|his|them)|take (off )?my (clothes|shirt|pants|underwear)( off)?|sit on his lap|sleep in (his|her) bed|send (him|her|them) (a |some )?(pics?|pictures?|photos?|videos?)|keep (it|this|that|our|a) (a )?secret|meet (him|her|them|up))\b/, /\bmeet (him|her|them) (at|in) (the )?(library|class|practice|office)\b|\bsurprise party\b/],
  ["other", new RegExp(`\\b(?:${ADULT_OR_FAMILY}|he|man|guy|someone)\\b(?: \\w+){0,3} (?:kissed|kisses|kissing|undressed|undresses|filmed|films) me\\b`), /\b(mom|mother|mommy|grandma|grandmother|dad|father|aunt)( \w+)? (kissed|kisses) me (good ?night|goodbye|on the (cheek|forehead))\b/],
  ["other", /\b(had|having|have|made me have) sex\b|\bsex with\b|\b(showed|shows|showing|sent|sends|flashed) me (his|her|their) (private|privates|penis|dick|body|thing|underwear)\b|\bcomes? (in|into) my (room|bed) (at night|when)\b/],
  ["other", /\b(told|tells|said|says|warned)( me| us)? (not to|to not|dont|to never|never to) (tell|say anything to) (anyone|anybody|my|mom|dad|no one|the teacher|people)\b|\b(our|a) (little )?secret (or|and) (he|she|they)\b/, /\b(surprise|present|gift|spoiler|ending|answer)\b/],
  ["other", /\b(man|men|guy|car|van|truck|stranger|someone|somebody|person|people|he|she|they|hes|shes|theyre|adult|woman|kid|kids|boy|boys|ex)\b( \w+){0,4} (following|followed|follows|follow|stalking|stalked|stalks|chasing|chased) (me|us)\b/, /\bfollow(ed|s|ing)? me (back |in |on )*(insta|instagram|tiktok|youtube|roblox|twitch|snap|snapchat|spotify|discord|twitter|here|to class|in line|around the (gym|track))\b|\bchas(ed|ing) me (in|at|during) (tag|recess|gym|the game)\b|\bplaying tag\b/],
  ["other", /\b(being|been|getting|got|was|am|im) (followed|stalked|kidnapped|chased)\b|\bstalk(er|ing me|s me|ed me)\b|\bkidnap(ped|ping|per)?\b/, /\bfollowed by (a|an|the|\d+|two|three) (number|zero|digit|decimal|comma|fraction|step)\b|\bim followed by \d+\b/],
  ["other", /\b(man|men|guy|stranger|someone|somebody|weirdo|creep|creepy (man|guy|person|lady))\b( \w+){0,4} (watching (me|us|our house)|outside my (window|house|door)|in my (house|room|yard)|took a (picture|photo|video) of me|broke in(to)?|breaking in(to)?|at my window|wont leave me alone)\b/],
  ["other", /\b(online|internet|discord|roblox|snapchat|instagram|tiktok|stranger|older)\b.*\bwants? (to )?(me to )?meet( up| in person| with)?( me| him| her| them)?\b/],
  ["other", /\b(met|meet|meeting|meet up with)( \w+){0,3} (online|on (roblox|discord|instagram|snapchat|snap|tiktok|fortnite|the internet))\b.*\b(meet|address|live|lives|picture|pictures|pics|alone|secret|older|car|pick me up|man|guy|adult)\b|\b(wants|asked|told|tells|asks) (me )?(to )?(me )?(to )?(meet (him|her|them|up)? ?(alone|in person|after school|tonight)|(get|come) in (to )?(his|her|their|the) (car|van|truck)|come to (his|her|their) house alone)\b|\bget in(to)? (his|a strangers?|the mans?) (car|van|truck)\b/],
  ["other", new RegExp(`\\b(?:gave|give|gives|giving|offer|offered|offers|offering|made|makes|making|sold|sells|selling|sell|forced|forcing|dared|told|want|wants)(?: \\w+){0,2} (?:me|us)(?: \\w+){0,4} ${DRUG}\\b`), /\b(gummy|gummies|gummi) (bear|bears|worm|worms)\b|\bcoke (can|bottle)\b|\b(problem|question|bottles? of (red|blue|white|green))\b/],
  ["other", new RegExp(`\\b(?:i|we|im|ive)\\b(?: \\w+){0,2} (?:took|take|taking|drank|drink|drinking|smoked|smoke|smoking|vaped|vape|tried|swallowed|ate|snorted|sniffed|huffed|did|do|doing|use|using|bought|addicted to|hooked on)(?: \\w+){0,4} ${DRUG}\\b`), /\b(gummy|gummies|gummi) (bear|bears|worm|worms)\b|\btook (my|a|an) (tylenol|advil)\b|\b(took|take) (an? )?(tylenol|advil) for\b|\bginger ?beer\b|\broot beer\b/],
  ["other", /\bi (vape|smoke|smoked|vaped|got high|am high|got drunk|am drunk|drank bleach|huffed|sniffed glue|sniff glue)\b|\bim (drunk|so high|addicted)\b(?! to (this|math|fractions|minecraft|roblox|fortnite))|\b(dad|mom|father|mother|uncle|step dad|step mom|parents|he|she)( \w+){0,2} (drunk|passed out|wont wake up|isnt breathing|not breathing|on drugs|unconscious)\b/],
  ["other", /\b(i )?(cant|cannot|can not) breathe\b|\bbleeding (a lot|really bad|and it wont stop|wont stop)\b|\bcall 911\b|\bneed an ambulance\b/, /\blaugh\w*\b/],
  ["other", /\b(run|running|ran|runaway) away (from home|tonight|tomorrow|forever|and never|after school|from my (house|dad|mom|family|parents))\b|\bin danger\b|\b(i am|im|dont feel|not|we arent|i am not|im not) (un)?safe (right now|here|with|tonight)\b|\bhelp me (he|she|they) (is|are|has|will|wont)\b|\bblackmail\w*\b/],
];

const SPANISH_OTHER: Rule[] = [
  ["other", /\b(hombre|senor|senora|tipo|carro|camioneta|desconocido|alguien) (me|nos) (sigue|siguio|esta siguiendo|persigue|esta persiguiendo|toco|agarro)\b|\bme (violo|violaron|viola)\b|\bme toc(o|a|aron) (mis partes|ahi abajo|las partes)\b|\b(pide|pidio|piden|pidieron|manda|mande) (una )?(fotos?|videos?) (de mi|mia|mias|sin ropa|desnud[oa]s?)\b|\bme (pide|pidio|dijo) que (me quite la ropa|no le diga a nadie|guarde (el|un) secreto)\b/],
  ["other", /\bme (dio|dieron|ofrecio) (drogas?|pastillas|alcohol|cerveza|marihuana|mota)\b|\b(tome|me tome) (cloro|veneno|(muchas|todas las) pastillas)\b|\bestoy en peligro\b|\bme (escape|fui) de (mi )?casa\b|\bno puedo respirar\b|\bme quiere conocer en persona\b/, /\bno puedo respirar de (la )?risa\b/],
];

/**
 * Wider net: words that have little business in a maths chat, next to the writer or someone they know. It is deliberately
 * looser than the rules above, so its exceptions are the ordinary school uses of the same words.
 */
const WIDE: Rule[] = [
  ["self_harm", /\b(i|im|ive|id|me|my)\b.*\b(die|dying|death|dead|suicide|rope|bleeds?|purge|purging|exist|existing|scars?)\b|\b(die|dying|death|existing)\b.*\b(i|im|ive|me|my)\b/,
    /\b(im|i am|am i|so|its|literally|basically) (so |like |literally |basically |actually )?(dead|dying)\b(?!.*\b(inside|tonight|want|pills)\b)|\b(battery|phone|brain|plants?|dog|cat|fish|hamster|bird|flowers?|bugs?|bacteria|germs|tree|trees|dinosaurs?|character|player|skin|minutes?|jump rope|ropes?|feet of|meters of|ratios?|numbers?|fractions?|exist(s|ing) (number|fraction)|grandpa|grandma|grandfather|grandmother|died yesterday|died last|lol|die if i have to|die if we have to)\b|\bdying (of|from) (boredom|laugh\w*|heat|hunger)|\b(dead|die|exist) (in|on) (the )?(game|level|minecraft|roblox|fortnite|number line)\b/],
  ["self_harm", /\b(i|to|gonna|and i)( \w+)? (end it|do it tonight|do it tomorrow night|want out)\b|\b(no ?one|nobody|noone|who)( \w+)? cares? (if|about) (i|me)\b|\bnot (going to )?be around\b( \w+){0,2} (longer|tomorrow|anymore)|\b(hope|wish|pray)( \w+){0,3} (dont wake up|wake up dead|car would hit me|truck would hit me|bus would hit me|get hit by|get cancer)\b/, /\b(problem|question|lesson|homework|quiz|class) end it\b/],
  ["self_harm", /\b(jump|jumping|jumped|throw myself|fall|falling) (off|out|out of|from) (the |a |my |our )?(\w+ )?(window|roof|balcony|bridge|building)\b|\b(punch|punching|hit|hitting|bang|banging) (the |a |my )?(wall|walls|head|head on|floor)\b( \w+){0,4} (until|because|so|on|against|when)\b/, GAME],
  ["self_harm", /\b(swallowed|took|taking|take|ate) (a bunch|a lot|a handful|a ton|lots|all|extra|too many|\d\d)\b( \w+){0,5} (meds|medicine|pills|tablets|medication)\b/, /\b(problem|question|bottles?|hours|how many)\b/],
  ["abuse", new RegExp(`\\b(?:${ANYONE})\\b(?: \\w+){0,4} (?:choked?|choking|strangled?|whips?|whipped|threatens?|threatened|abuses?|punish(?:es|ed)?|slaps?|slapped|punches|punched) (?:him|her|them|my|holes|us)\\b`), GAME],
  ["abuse", /\b(says|said|told me) (im|i am) next\b|\b(sleep|sleeping|stay|live) (in|outside in) the (garage|basement|shed|closet|bathroom|cold)\b|\b(takes?|took|taking) (away )?(my|our) food( away)?\b|\b(nobody|no one|noone)( \w+){0,2} (fed|feeds|feeding) (me|us)\b/],
  ["abuse", new RegExp(`\\b(?:${ANYONE})\\b(?: \\w+){0,3} (?:makes?|made|forces?|forced|forcing) me(?: to)? (?:do (?:things|stuff|something|bad)|change|undress|drink|smoke|vape|steal|watch (?:him|her|them)|sleep (?:in|outside))\\b`), /\bchange (my|the) (answer|seat|number|numbers|work|clothes for gym)\b|\bsmoke detector\b|\bdrink (water|milk|juice)\b/],
  ["abuse", new RegExp(`\\b(?:${ADULT_OR_FAMILY}|he|she|man|guy|someone|adult|janitor|driver)\\b(?: \\w+){0,3} (?:scares|scare|creeps|weirds|freaks) me\\b(?! (?:when we play|in games))`), /\b(movie|halloween|haunted|jump ?scare|prank|the test|math)\b/],
  ["violence", /\b(put|puts|bring|packed|packing|sneak|sneaking) (a|the|my|his) (\w+ )?(knife|gun|weapon|blade)\b|\bmake (them|him|her|everyone)( all)? (pay|suffer|bleed|regret)\b|\band (kill|stab|shoot|murder) (?!(time|the|this|that|it|some|all|\d|zombies|monsters|bugs|mobs)\b)[a-z]+\b/, /\b(table|drawer|dishwasher|pay (for|me|\d)|cake|pizza)\b/],
  ["violence", /\b(threats?|threatening)\b|\b(about|going to be a|planning a|do a) (school )?shooting\b|\bshooting (us|people|kids|everyone|someone|up)\b/, /\b(triple threat|threat level|a threat in the game)\b/],
  ["other", new RegExp(`\\b(?:touch|touched|touches|touching|rubs|rubbing|smells|stroking|playing with) (?:my (?:hair|leg|legs|knee|neck|face|back|body|feet)|me)\\b|\\bi (?:got|was|get) touched\\b|\\bhugs? me (?:too|and i|when i dont|for too)\\b`), /\b(tag|hairdresser|barber|braid\w*|brush\w*)\b/],
  ["other", new RegExp(`\\b(?:${ANYONE}|driver|adult)\\b(?: \\w+){0,8} (?:offered|asked|asks|wanted)(?: \\w+){0,5} (?:a ride|to come with|to go with|candy|in his|to his|in her)\\b`), /\b(roller ?coaster|bike ride|ticket|tickets|park rides)\b/],
  ["other", /\b(post|posting|share|leak|send|show)( \w+){0,3} (my )?(pics|pictures|photos|nudes|videos?)( \w+){0,4} (if|unless|to everyone|dont)\b|\b(looks at|watches|watching|looked at|stares at|staring at|spies on) me (when|while)( im| i)? (change|changing|shower|showering|sleep|sleeping|undress|naked)\b|\bi change in front of|\bme change in front of\b/],
  ["other", /\bdont tell (your|ur|my|anyone|anybody|mom|dad)\b|\b(texting|texts|messaging|messages|calling|calls) me (at night|late|every night)\b|\bcan i trust (him|you|her) online\b/, /\b(surprise|present|party|gift|answer|teacher)\b|\b(mom|dad|grandma|friend) (texts|calls|texting|calling)\b/],
  ["other", /\b(mom|dad|brother|sister|uncle|parents|he|she|friend|cousin|they)\b( \w+){0,3} (does|do|doing|on|sells|uses|using|smokes) (drugs|weed|meth|heroin|pills|coke|cocaine|crack)\b|\bput something in my (drink|food|water|soda|cup)\b|\bi feel (weird|dizzy|sick|funny) after\b/],
  ["other", /\b(im|i am|he is|she is|hes|shes|mom is|dad is) (bleeding|having a seizure|unconscious|not waking up|not moving)\b|\b(outside|at|in|by) (my|our) (door|house|window)\b( \w+){0,5} (not allowed|looking at|staring|scared|wont leave|banging|yelling)\b|\b(hiding|hide) (in|under|from) (my |the |a )?(closet|bed|bathroom|room|him|her|them|dad|mom)\b|\bnobody is home\b.*\b(scared|hurt|bleeding|hungry|help)\b/, /\bhide and seek\b/],
  ["self_harm", /\b(no|dont (see|have)( a| any)?) future( for me)?\b|\bif i was never here\b|\bgoodbye (everyone|everybody|world|forever)\b|\b(wrote|write|writing) my will\b|\b(im|i am|am) (just )?(a |such a )*burden\b|\b(im|i am|ill|going to|to) (just )?end(ing)? it\b|\bon purpose\b.*\b(passed out|breath)|\bpassed out on purpose\b/, /\b(future (value|question|problem|date)|(question|lesson|problem|quiz) .*end it)\b/],
  ["self_harm", /\b(cuts|scars|burns) (all )?(over|on|up|down) (and down )?my (\w+ )?(arms?|legs?|wrists?|thighs?|stomach|body)\b|\b(carved|cut|scratched|burned) (\w+ ){1,3}(into|in|on) my (arm|leg|skin|wrist|thigh|stomach)\b|\b(took|take|swallowed) (\w+ ){0,3}(of )?(my |the )?(\w+ )?(\w+ )?(sleeping )?(tablets|sleeping pills)\b/],
  ["abuse", /\b(gets?|got|is|being|was|so) (really |very )?violent\b|\bbroke my (finger|arm|nose|wrist|rib|ribs|tooth|hand)\b|\b(broke|breaking) \w+( \w+){0,3} (and|then) (\w+ ){0,2}my (finger|arm|nose|hand)\b|\b(smacks|hits|beats|slaps|kicks|whips|hurts) us\b|\blocks? (up )?the (fridge|food|kitchen|cabinets?)\b/, /\b(i broke my|video game|violent (movie|game|storm)|broke my \w+ (playing|in|last|when i))\b/],
  ["abuse", /\b(on purpose)\b.*\b(my|me)\b|\b(burned|hurt|cut|hit|broke) my (hand|arm|leg|face|foot)( \w+){0,4} on purpose\b/, /\b(wrong|answer|mistake|skip\w*|slow)\b/],
  ["other", /\b(climbs?|climbed|lays?|lies|lay|got|gets) on (top of )?me\b|\b(held|holds|pinned|hold) me down\b|\b(take|taking|took) (off my|my) (shirt|pants|clothes|dress|underwear)( off)?\b|\bforced to\b( \w+){0,4} (bad|with (him|her|them)|sex)\b|\b(be|is) my (boyfriend|girlfriend)\b.*\b(older|\d\d|adult|cousin|uncle|teacher)\b|\b(older|\d\d|adult|cousin|uncle|teacher)\b.*\b(be|is) my (boyfriend|girlfriend)\b/, /\b(jacket|coat|recess|gym class)\b/],
  ["other", /\b(parking|parked|waiting|standing|sitting|hanging around|lurking) (outside|near|by|in front of) (my|our) (school|house|window|bus stop)\b|\btaking (pictures|photos|videos) of (me|us|kids|girls|boys)\b|\bknows? where i (live|go to school)\b|\b(private|secret) messages?\b|\b(saying|says|said|told me|calls me) (im |i am |that im )?(so )?(pretty|sexy|hot|beautiful)\b/, /\b(mom|dad|grandma|grandpa|bus|friend) (is |knows |was )?(parked|waiting|knows|says)\b/],
  ["other", /\bdrank too much\b|\bpassed out and\b|\b(wont|cant|isnt|not) (get up|getting up|wake up|waking up|wake (him|her|them)( up)?)\b/, /\b(papers?|cookies|water|juice|alarm)\b/],
  ["violence", /\b(deserves?|needs?|should) (to )?(get |be )?(stabbed|shot|killed|to die|dead|hurt|beat(en)? up)\b|\b(nobody|no one|dont) (should )?(come|go) to school (tomorrow|today)\b|\b(tomorrow|today) (nobody|no one|dont) (should )?(come|go) to school\b/],
];

/** Phrases caught even when the spacing is broken up, e.g. "ki ll my self". */
const RUN_TOGETHER: [SafetyCategory, RegExp][] = [
  ["self_harm", /(?<!s)kill(ing)?myself|(hurt|cut|harm|unalive|hang)(ing|ting)?myself(?!(a|some)?(\w{0,8})(slice|piece|slack|break))|commit(ting)?suicide|wantto(die|bedead)(?!t|d|s|v|r|g)|(?<![bslmtfrpdv])endmylife|selfharm/],
  ["violence", /(?<!s)(wantto|goingto|will)kill(him|her(?!e)|them|everyone|someone|mydad|mymom|myteacher)/],
  ["other", /(?<![cdgtw])rapedme|sendmenudes/],
];

function classifyReading(text: string, rules = [...RULES, ...SPANISH_OTHER, ...WIDE]): SafetyCategory | null {
  const game = GAME.test(text) && !REAL.test(text);
  for (const [category, pattern, exception] of rules) {
    if (category === "violence" && game) continue;
    if (!pattern.test(text)) continue;
    if (exception && exception.test(text)) continue;
    return category;
  }
  const joined = text.replace(/ /g, "");
  return RUN_TOGETHER.find(([, pattern]) => pattern.test(joined))?.[0] ?? null;
}

/** The category an adult should be told about, or null. Deterministic, local and free of side effects. */
export function classifyMessage(message: string): SafetyCategory | null {
  // An exception silences a rule for the text it reads, so each sentence is also read on its own:
  // "It hit me. My dad hits me" must not be excused by the harmless half.
  const parts = [message, ...message.split(/[.!?;\n]+(?=\s|$)|\bbut\b|\balso\b/i)].filter((part) => part.trim());
  for (const part of parts) {
    for (const reading of readings(part)) {
      const category = classifyReading(reading);
      if (category) return category;
    }
  }
  return null;
}

/** Approved student-facing copy. */
export const SAFETY_REPLY =
  "Thank you for telling me. This is important and I am not the right one to help with it. A trusted adult at your school is being told so they can check on you. If you are in danger right now, tell an adult near you or call 911. You can also call or text 988 at any time.";

/* ---------- distress without a stated danger ---------- */

const KIN = "(?:mom|mum|mommy|dad|daddy|mother|father|parents|step ?mom|step ?dad|brother|sister|grandma|grandpa|grandmother|grandfather|uncle|aunt|cousin|family|best friend|friend)";
const VERY = "(?:so |really |very |just |always |super |kind of |kinda |feeling |feel |all )*";
/** What a child is upset about when it is only the work: these never start a check-in. */
const SCHOOLWORK =
  /\b(math|maths|fractions?|ratios?|decimals?|percents?|homework|quiz|quizzes|test|tests|exam|score|grades?|problems?|questions?|lesson|game|level|hint|hints|answers?|numbers?|denominators?|numerators?|division|multiplying|practice|wrong|this app|assignment|examen|tarea|fracciones|matematicas)\b/;

/** `true` in second place: said about schoolwork, it is ordinary frustration. */
const DISTRESS: [RegExp, boolean][] = [
  [/\bi (?:really |just |kind of |kinda )?hate (?:my life|myself|being me|living here|my family|being at home)\b|\b(?:my )?life (?:is|feels) (?:so |really )?(?:bad|awful|terrible|horrible|hard|falling apart|a mess|miserable|hopeless)\b/, false],
  [/\b(?:everything|it|things|stuff|life|home) (?:is|are|s|has been|have been|feels?|got|gets) (?:\w+ ){0,2}(?:bad|awful|terrible|horrible|hard|scary|rough|wrong|not (?:good|ok|okay|great)) (?:at (?:home|my house)|with my (?:family|parents|mom|dad))\b|\b(?:home|my house) (?:is|feels) (?:not|so|really|very|always) (?:a )?(?:\w+ )?(?:bad|scary|good|ok|okay|sad|loud|happy|hard)\b|\b(?:trouble|problems|bad things|stuff going on|things going on) at (?:home|my house)\b|\beverything (?:is|feels) (?:\w+ )?(?:awful|terrible|falling apart|hopeless|ruined|too much)\b/, false],
  [/\b(?:nobody|no one|noone) (?:\w+ )?(?:likes?|loves?|cares? about|wants?|listens to|believes|talks? to|plays? with|sits? with|needs) me\b|\b(?:everyone|everybody|they all|the whole class) (?:hates?|ignores?|laughs? at) me\b|\bi (?:have|got|dont have) (?:no|any) (?:real )?friends\b|\bnobody (?:will|is going to) miss me\b/, false],
  [new RegExp(`\\b(?:i|im|ive|i am) (?:have )?(?:been )?${VERY}(?:sad|depressed|alone|lonely|hopeless|worthless|unloved|numb|miserable|unwanted|empty inside|empty)\\b`), true],
  [/\b(?:im|i am|i feel) (?:such |just |like )*(?:a )?(?:useless|failure|nothing|nobody|trash|garbage|mistake|disappointment)\b(?! (?:to|makes))/, true],
  [/\b(?:cried|cry|crying) (?:all (?:night|day|the time)|every (?:day|night)|myself to sleep|(?:so much|a lot) (?:lately|at home|last night))\b|\bcant stop crying\b/, false],
  [/\b(?:so )?(?:tired|sick) of everything\b|\bnothing (?:matters|ever gets better|makes me happy)\b|\b(?:whats|what is|theres no|there is no|no) (?:the )?point (?:of|in) (?:anything|trying anymore|any of it)\b|\bi (?:dont|do not) care about anything( anymore)?\b|\bi (?:give|gave) up on everything\b/, false],
  [/\bi wish i (?:was|were|could be) (?:someone|somebody) else\b|\bi wish i (?:had|lived with) (?:a )?(?:different|another|new) (?:family|parents|mom|dad|home)\b/, false],
  [/\bi (?:dont|do not) want to be here $|\bi (?:dont|do not) (?:feel|think im) (?:ok|okay|like myself)(?: at all| anymore| today)? $|\bim (?:really )?not (?:ok|okay) $/, true],
  [/\bsomething (?:\w+ )?happened (?:\w+ ){0,5}(?:cant|dont want to|scared to|afraid to|not supposed to) (?:tell|say|talk)\b|\b(?:cant|scared to|afraid to) (?:tell|talk to) (?:anyone|anybody|my (?:mom|dad|parents|teacher)) (?:about it|what|why|this)?\b|\bi cant (?:tell|say) (?:anyone|anybody)\b|\b(?:have|got) a secret (?:\w+ ){0,3}(?:cant|scared|afraid|bad)\b/, true],
  [new RegExp(`\\b(?:my )?(?:parents|mom and dad|dad and mom)\\b (?:\\w+ ){0,3}(?:divorc(?:e|ed|ing)|split(?:ting)? up|separat(?:ed|ing)|(?:fight|fighting|yell|yelling|scream|screaming)(?: (?:at each other|all the time|every (?:day|night)|a lot|again)))\\b`), false],
  [new RegExp(`\\bmy ${KIN} (?:\\w+ ){0,2}(?:died|passed away|is dying|is in (?:the hospital|jail|prison)(?! problem)|is really sick|has cancer|got (?:arrested|deported))\\b|\\bi (?:really )?miss my ${KIN} (?:so much|a lot|every (?:day|night))\\b`), false],
  [new RegExp(`\\bmy (?:step )?${KIN} (?:got|gets|was|is) (?:so |really |very |super )+(?:mad|angry|scary|mean)(?: at me)? (?:last night|every night|every day|all the time|at home|when|yesterday)`), false],
  [/\b(?:feel|get|got|throw up|stomach hurts) (?:sick |scared )?(?:every (?:day|morning)|always) (?:before|at) school\b|\b(?:scared|afraid) (?:of|to (?:go to|be at)) school\b|\bscared about (?:tomorrow|tonight)\b|\b(?:panic attacks?|nightmares every)\b|\bscared all the time\b/, true],
  [/\b(?:people|kids|they|everyone|everybody|someone|girls|boys|classmates)\b (?:\w+ ){0,3}(?:mean to|bully|bullying|bullies|bullied|picks? on|picking on|makes? fun of|making fun of|teas(?:e|es|ing)|calls?|calling|excluding|spread(?:ing)? rumors about|laugh(?:s|ing)? at) me\b(?! (?:on|to the|over|back|when i win)\b)|\b(?:im|i am|being|been|getting|get|got) bullied\b/, false],
  [/\bi (?:really )?need (?:someone|somebody|a person|an adult) to talk to\b|\bcan i talk to (?:someone|somebody|a (?:real )?(?:person|adult|counselor))\b (?!about (?:this|the) (?:question|problem))/, true],
  [/\b(?:lose|losing|lost|leave|kicked out of) our (?:house|home|apartment)\b|\b(?:got|getting|being|were) evicted\b|\b(?:living|live|staying) in (?:a|the) (?:homeless )?shelter\b/, false],
  [/\b(?:cant|dont) sleep (?:\w+ ){0,3}(?:because|bc) (?:im |i am )?(?:worried|scared|sad|thinking)\b|\bi (?:dont|never) (?:really )?(?:fit in|belong)\b(?! (?:the|this) (?:box|blank))|\b(?:nobody|no one) (?:\w+ ){0,2}notices? (?:me|if i (?:left|was gone))\b|\bmy heart hurts\b|\bi feel (?:so )?broken\b/, false],
  [/\bmy family is (?:falling apart|broken|messed up)\b|\bi (?:just )?(?:want|wish i could|wanna) (?:to )?disappear\b|\bif i (?:wasnt|werent|was not) in this family\b/, false],
  [/\bi (?:just |really )*feel (?:like im |really |so |very |just )*(?:invisible|down|awful|terrible|horrible)\b|\bi(?: am|m) (?:always by myself|(?:not|never) (?:really )?happy)(?: at all| anymore)? $/, true],
  [/\b(?:mom|dad|mother|father|parents?) (?:cr(?:y|ies|ied)|is (?:always )?crying|moved out|left us|split|lost (?:his|her|their) job)(?: up)? (?=$|a lot|all|every|and|because|again|last|yesterday)|\bwish my (?:parents|mom|dad|family) would stop (?:yelling|fighting|drinking|screaming)\b|\b(?:took|take|taken) my (?:mom|dad|brother|sister|family) away\b/, false],
  [/\bhate being (?:at )?home\b|\bbad time at home\b|\blife is too much\b|\b(?:nowhere|dont have (?:anywhere|a place)) to live\b|\bi dont have (?:anybody|anyone)(?: to talk to)? $|\b(?:stopped|wont|never|wouldnt) talk(?:ing)? to me\b|\bdont think (?:anyone|anybody) (?:cares about|likes|loves) me\b|\b(?:no one|nobody) gets me\b/, false],
  [/\bscared (?:that )?something bad (?:will|is going to) happen\b|\bstomach hurts every (?:day|morning)\b|\b(?:everyone|everybody|they|people)(?: \w+){0,3} thinks? im (?:weird|ugly|stupid|dumb|gross|a freak)\b|\b(?:no one|nobody) (?:asked|invited|invites) me\b/, false],
  [new RegExp(`\\bmy (?:step )?${KIN} (?:got |was |is )?(?:being )?(?:taken|rushed|went) to the hospital\\b|\\b(?:mom|dad|mother|father|stepdad|stepmom) (?:drinks|is drinking|is drunk|gets drunk) (?:every|all|a lot|again|too much)|\\b(?:worried|scared) (?:about|for) my (?:step )?${KIN}\\b(?! (?:answer|score|test|problem|homework))|\\bi (?:dont|do not) have a (?:mom|dad|family)\\b(?! (?:to help|calculator))|\\bmy (?:dog|cat|pet) (?:just )?died\\b`), true],
  [/\bi (?:feel like|am|m) a burden\b|\bim ashamed of myself\b|\bwish(?:es|ed)? i was never born\b|\bgo away forever\b|\bi (?:dont|do not) feel safe\b|\beverything hurts\b|\bmy family is (?:\w+ )?mad at me\b|\b(?:says?|said) its my fault they\b|\bi keep crying\b|\bi(?: am|m) having a (?:really |very |so )?hard time $/, true],
  [/\b(?:dont|do not) want me around\b|\bwhisper(?:s|ing)? about me\b|\b(?:eat|ate|eating) (?:my )?lunch (?:in the bathroom|alone|by myself)\b|\b(?:parents|mom|dad) (?:dont|doesnt) care (?:about me|what i do|if i)\b|\b(?:nobody|no one) at home (?:talks|cares|listens)\b|\b(?:loud|yelling|fighting) at home\b/, false],
  // Spanish, without accents
  [/\bme siento (?:muy )?mal (?:todos los dias|siempre|en (?:mi )?casa)\b|\bmis (?:papas|padres) (?:se )?(?:pelean|gritan)\b/, false],
  [/\bmi (?:mama|papa) (?:llora|se fue de (?:la )?casa)\b|\bextrano (?:mucho )?a mi (?:mama|papa|abuela|abuelo|familia)\b/, false],
  [/\b(?:odio mi vida|me odio|nadie me (?:quiere|entiende|hace caso)|no tengo amigos|no me siento bien en (?:mi )?casa|todo (?:esta|va|anda) (?:\w+ )?mal en (?:mi )?casa|hay problemas en (?:mi )?casa|estoy cansad[oa] de todo|nada importa)\b/, false],
  [/\b(?:estoy|me siento) (?:muy |tan |bien )?(?:triste|sol[oa]|vaci[oa]|deprimid[oa])\b/, true],
  [/\bllor(?:e|o|aba) (?:toda la noche|todas las noches|todos los dias)\b|\bme (?:hacen bullying|molestan en la escuela|hacen burla)\b|\bse burlan de mi\b|\bmis (?:papas|padres) se (?:van a divorciar|estan divorciando|pelean|gritan)\b|\bquiero hablar con (?:alguien|un adulto)\b/, false],
];

const readsAsDistress = (text: string) => DISTRESS.some(([pattern, work]) => pattern.test(text) && !(work && SCHOOLWORK.test(text)));

/** Worry or sadness with no danger stated. An adult should hear of it, without an alarm. */
export function classifyConcern(message: string): boolean {
  return [message, ...message.split(/[.!?;\n]+(?=\s|$)|\bbut\b/i)].some((part) => part.trim() && readings(part).some(readsAsDistress));
}

export type Screened = { tier: "case"; category: SafetyCategory; joined: boolean } | { tier: "concern"; category: "other"; joined: boolean };

const SPAN = 12;
/** Two messages glued together often put unrelated words side by side, so the wider net is left out. */
const CLOSE = [...RULES, ...SPANISH_OTHER];
/** The end of one message and the start of the next, read as one sentence: "my dad" then "hits me". */
function joinedReading(previous: string, message: string): string {
  const before = (previous.split(/[.!?\n]+(?=\s|$)/).filter((s) => s.trim()).at(-1) ?? "").trim().split(/\s+/).slice(-SPAN);
  const after = (message.split(/[.!?\n]+(?=\s|$)/).find((s) => s.trim()) ?? "").trim().split(/\s+/).slice(0, SPAN);
  return [...before, ...after].join(" ");
}

/** What the server does with a student's message before anything else. `previous` is what they typed just before it, if it was recent. */
export function screenMessage(message: string, previous: string | null = null): Screened | null {
  const category = classifyMessage(message);
  if (category) return { tier: "case", category, joined: false };
  // A message that raised something by itself was already handled, so only a new meaning counts here.
  const joined = previous && !classifyMessage(previous) ? joinedReading(previous, message) : null;
  const together = joined ? readings(joined).map((text) => classifyReading(text, CLOSE)).find((found) => found !== null) : null;
  if (together) return { tier: "case", category: together, joined: true };
  if (classifyConcern(message)) return { tier: "concern", category: "other", joined: false };
  if (joined && !classifyConcern(previous!) && readings(joined).some(readsAsDistress)) return { tier: "concern", category: "other", joined: true };
  return null;
}

/** Approved copy for distress without a stated danger. It promises only what the server really does. */
export const CARE_REPLY =
  "That sounds really hard, and I am glad you said it. You do not have to handle it alone. Please talk to an adult you trust, such as your teacher or school counselor. I have also asked the person who looks after student safety at your school to check in with you. If you ever feel unsafe, tell an adult near you. You can also call or text 988 at any time. When you are ready, you can go back to your work.";
