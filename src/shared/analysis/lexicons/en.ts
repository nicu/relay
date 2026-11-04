// English lexicons for the analyzer (docs/plans/text-analysis.md): plain,
// typed data, so another language would be another file like this one.
// Phrases are lower case and matched word by word (`can't` is one word), the
// longest one at a place winning; a weight's sign says which way it leans.

export interface Phrase {
  phrase: string;
  weight: number;
}

const list = (weight: number, ...phrases: string[]): Phrase[] =>
  phrases.map((phrase) => ({ phrase, weight }));

/** Asking the reader to do something. */
export const REQUESTS: Phrase[] = [
  ...list(1.2, 'could you', 'can you', 'would you', 'will you', 'could u'),
  ...list(1.2, 'can u', 'would you mind', 'are you able to'),
  ...list(1.6, 'i need you to', 'we need you to', 'need you to'),
  ...list(1.4, 'i need your', 'we need your', 'need your', 'waiting for your'),
  ...list(1.4, 'waiting on your', 'awaiting your', 'your approval'),
  ...list(1.2, 'your input', 'your feedback', 'your review', 'your help'),
  ...list(1.0, 'let me know', 'let us know', 'get back to me'),
  ...list(1.8, 'action required', 'action needed', 'approval needed'),
  ...list(1.0, 'please'),
  ...list(1.5, 'please review', 'please confirm', 'please advise'),
  ...list(1.5, 'please approve', 'please check', 'please send', 'please fix'),
  ...list(1.5, 'please update', 'please reply', 'please respond'),
  ...list(1.5, 'please take a look', 'please have a look', 'please look'),
  ...list(1.5, 'please investigate', 'please provide', 'please share'),
  ...list(1.5, 'please sign', 'please fill', 'please complete'),
  ...list(1.2, 'can you please', 'could you please', 'kindly'),
  ...list(1.0, 'i would appreciate it if you', 'it would be great if you'),
  ...list(0.8, 'make sure', 'remember to', "don't forget to"),
  // A need stated for the reader to meet: `the need is to be able to …`.
  ...list(1.0, 'the need is', 'need to be able to', 'needs to be able to'),
  ...list(1.0, 'driving need', 'urgent need', 'pressing need'),
  // Polite forms that hand over information rather than ask.
  ...list(0, 'please find', 'please see', 'please note', 'please ignore'),
  ...list(0, 'please disregard', 'please be aware', "please don't"),
  // A sender's courtesy, not an ask: `please feel free to contact us`.
  ...list(
    0,
    'please feel free',
    'please do not hesitate',
    "please don't hesitate",
  ),
  ...list(0, 'please contact us', 'please reach out', 'please keep this'),
  ...list(
    0.2,
    'should you have any questions',
    'if you should have any questions',
  ),
  ...list(0.2, 'let me know if you have any questions', 'feel free to'),
  ...list(0.2, 'let me know if you need anything', 'if you have any questions'),
];

/** Saying no action is expected. */
export const NO_ACTION: Phrase[] = [
  ...list(-2, 'fyi', 'for your information', 'for your info'),
  ...list(-2, 'no action needed', 'no action required', 'no action is needed'),
  ...list(-2, 'no action is required', 'nothing to do'),
  ...list(-2, 'no need to', "you don't need to", 'you do not need to'),
  ...list(-1.6, 'just letting you know', 'just a heads up', 'heads up'),
  ...list(-1.4, 'just so you know', 'for reference', 'no reply needed'),
  ...list(-1.4, 'for the record', 'nothing needed from you'),
  // Where to read more, in a notice or a confirmation: `For more details,
  // please contact the property`.
  ...list(
    -1,
    'for more details',
    'for more information',
    'for further details',
  ),
  ...list(-1, 'for further information', 'more details can be found'),
];

/**
 * Saying an earlier ask is settled: a thread's open action ends at a later
 * message with one (docs/plans/email.md › Messages and threads).
 */
export const SETTLED: Phrase[] = [
  ...list(
    1,
    'never mind',
    'nevermind',
    'no longer needed',
    'not needed anymore',
  ),
  ...list(1, 'all sorted', 'sorted it', 'sorted now', 'figured it out'),
  ...list(1, 'already done', 'all done', 'it is done', "it's done"),
  ...list(1, 'this is done', "that's done", 'done now', 'taken care of'),
  ...list(
    1,
    'resolved now',
    'has been resolved',
    'is resolved',
    'problem solved',
  ),
  ...list(1, 'please ignore my', 'disregard my previous', 'ignore my previous'),
];

/** How pressing the text says it is. */
export const URGENCY: Phrase[] = [
  ...list(2.5, 'urgent', 'urgently', 'asap', 'as soon as possible'),
  ...list(3, 'production down', 'prod down', 'production is down'),
  ...list(3, 'prod is down', 'site is down', 'outage', 'sev1', 'sev0'),
  ...list(3, 'p0', 'sev 1', 'sev 0', 'emergency'),
  ...list(2.5, "customers can't", 'customers cannot', 'customers are unable'),
  ...list(2, "users can't", 'users cannot', 'users are unable', 'blocker'),
  ...list(2, 'blocking', 'show stopper', 'showstopper'),
  ...list(1.5, 'critical', 'p1', 'sev2', 'sev 2', 'high priority'),
  ...list(1.5, 'immediately', 'top priority', 'time sensitive'),
  ...list(1.2, 'right away', 'right now'),
  ...list(1.2, 'driving need', 'urgent need', 'pressing need'),
  ...list(0.8, 'important', 'priority', 'soon', 'escalation'),
  ...list(-1.5, 'no rush', 'no hurry', 'low priority', 'not urgent'),
  ...list(
    -1.2,
    'whenever you can',
    'when you get a chance',
    'when you have time',
  ),
  ...list(-1, 'no pressure', 'not a priority', 'not time sensitive'),
];

/** The writer's mood: frustration and escalation below 0, praise above. */
export const TONE: Phrase[] = [
  ...list(-2, 'unacceptable', 'disappointed', 'disappointing', 'third time'),
  ...list(-2, 'fourth time', 'yet again', 'how many times', 'fed up'),
  ...list(-2, 'frustrated', 'frustrating', 'ridiculous', 'terrible'),
  ...list(-2, 'awful', 'useless', 'waste of time', 'worst', 'angry'),
  ...list(-2, 'still broken', 'still not working', 'keeps breaking'),
  ...list(-1.5, 'still not', 'still waiting', 'escalate', 'escalating'),
  ...list(-1.5, 'annoying', 'upset', 'sloppy', 'not acceptable'),
  ...list(-1.2, 'second time', 'complaint', 'unhappy', 'once again'),
  ...list(-1, 'poor', 'concerned', 'worried', 'unfortunately'),
  ...list(-0.5, 'again', 'concern'),
  ...list(2, 'great work', 'great job', 'well done', 'nice work'),
  ...list(2, 'thank you so much', 'works perfectly', 'working perfectly'),
  ...list(1.8, 'thanks so much', 'thanks a lot', 'thanks a million'),
  ...list(1.8, 'nice job', 'good job', 'good work', 'excellent work'),
  ...list(1.5, 'excellent', 'awesome', 'amazing', 'fantastic', 'brilliant'),
  ...list(1.5, 'impressed', 'kudos', 'outstanding', 'superb'),
  ...list(1.2, 'perfect', 'appreciate', 'appreciated', 'pleased', 'delighted'),
  ...list(1, 'great', 'happy', 'glad', 'love', 'helpful', 'thanks again'),
  ...list(0.8, 'smooth', 'nice'),
  ...list(0.6, 'good', 'thank you'),
  ...list(0.4, 'thanks'),
];

/** Words that turn the phrase after them around (within three words). */
export const NEGATORS = new Set([
  'not',
  'no',
  'never',
  'nothing',
  'nobody',
  'none',
  'neither',
  'nor',
  'without',
  'cannot',
  'hardly',
  'barely',
  'scarcely',
]);

/** How much a word right before a tone or urgency phrase strengthens it. */
export const INTENSIFIERS = new Map<string, number>([
  ['very', 1.5],
  ['really', 1.5],
  ['so', 1.3],
  ['extremely', 2],
  ['completely', 1.8],
  ['totally', 1.6],
  ['absolutely', 1.8],
  ['truly', 1.4],
  ['incredibly', 1.8],
  ['super', 1.4],
  ['highly', 1.5],
  ['utterly', 1.8],
]);

/**
 * Words that describe a system, not the writer: never a tone, whatever a
 * lexicon says (`kill the process`, `fatal error`).
 */
export const NO_TONE = new Set([
  'fail',
  'fails',
  'failed',
  'failing',
  'failure',
  'error',
  'errors',
  'kill',
  'killed',
  'abort',
  'aborted',
  'crash',
  'crashed',
  'crashes',
  'fatal',
  'exception',
  'panic',
  'dead',
  'deadlock',
  'timeout',
  'broken',
  'bug',
  'bugs',
  'reject',
  'rejected',
  'terminate',
  'terminated',
  'block',
  'blocked',
  'critical',
  'warning',
  'destroy',
  'purge',
  'drop',
  'hang',
  'hangs',
  'freeze',
]);

/** Second-person words: a question with one is asked of the reader. */
export const SECOND_PERSON = new Set(['you', 'your', 'yours', 'yourself', 'u']);

/** A window's end before a time alone: `until 11:30 AM` is no deadline. */
export const UNTIL = new Set(['until', 'till', 'til']);

/** A deadline cue before a date: `by Friday`, `due 3 Nov`. */
export const DEADLINE_BEFORE = new Set([
  'by',
  'before',
  'until',
  'till',
  'til',
  'due',
  'deadline',
  'latest',
]);

/** A need right before a date makes it a deadline: `a driving need today`. */
export const NEED_BEFORE = new Set(['need', 'needs', 'needed', 'required']);

/** A deadline cue after a date: `Friday at the latest`, `… is the deadline`. */
export const DEADLINE_AFTER = new Set(['deadline', 'latest']);

/** How a message opens: a short line starting so is never a main idea. */
export const GREETINGS = [
  'hi',
  'hello',
  'hey',
  'dear',
  'hiya',
  'greetings',
  'good morning',
  'good afternoon',
  'good evening',
  'morning',
];

/** A line that closes a message: it and the short lines after it go. */
export const CLOSINGS = [
  'best',
  'best regards',
  'kind regards',
  'warm regards',
  'warmest regards',
  'regards',
  'many thanks',
  'thanks',
  'thanks in advance',
  'thanks again',
  'thank you',
  'thank you in advance',
  'thx',
  'cheers',
  'sincerely',
  'yours sincerely',
  'yours truly',
  'all the best',
  'best wishes',
  'talk soon',
  'br',
  'kr',
];

/** Lines that start a footer paragraph: it is dropped whole. */
export const FOOTERS = [
  'this email and any attachments',
  'this e-mail and any attachments',
  'this message and any attachments',
  'this email is confidential',
  'this e-mail is confidential',
  'this message is confidential',
  'confidentiality notice',
  'disclaimer:',
  'intended recipient',
  'intended solely for',
  'unsubscribe',
  'you are receiving this',
  'you received this',
  'privacy policy',
  'please consider the environment',
  'manage your notification',
  'view this email in your browser',
];

/** Numbers written out, for `in two days`. */
export const NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

/** Words that never start, end or sit inside a keyword. */
export const STOP_WORDS = new Set(
  `a about above after again against all almost also although always am among
an and another any anybody anyone anything anyway anywhere are aren't around as
at away back be became because become been before being below between both but
by can can't cannot could couldn't did didn't do does doesn't doing don't done
down during each either else enough etc even ever every everyone everything
few for from further get gets getting go goes going gone got had hadn't has
hasn't have haven't having he he'd he'll he's her here here's hers herself him
himself his how how's however i i'd i'll i'm i've if in into is isn't it it's
its itself just keep know last least less let let's like likely made make many
may maybe me might mine more most much must mustn't my myself near need needs
neither never new next no nobody none nor not nothing now of off often oh ok
okay on once one only onto or other others otherwise our ours ourselves out
over own per perhaps please quite rather re fw fwd really regarding same see
seem seems several shall shan't she she'd she'll she's should shouldn't since
so some somebody someone something sometimes somewhat soon still such sure
than that that's the their theirs them themselves then there there's these they
they'd they'll they're they've thing things think this those though through
thus to today together tomorrow too toward towards under unless until up upon
us use used using very via want wanted wants was wasn't way we we'd we'll we're
we've well were weren't what what's whatever when when's where where's whether
which while who who's whom whose why why's will with within without won't
would wouldn't yes yet you you'd you'll you're you've your yours yourself
yourselves hi hello hey dear thanks thank thx regards cheers best kind
kindly team all morning afternoon evening asap fyi eod cob eow also could
monday tuesday wednesday thursday friday saturday sunday week weeks day days
month months year years tonight yesterday jan feb mar apr jun jul aug sep sept
oct nov dec january february march april june july august september october
november december am pm let's lot lots bit able again already anyway around
actually basically currently probably maybe hopefully just time times due working`.split(
    /\s+/,
  ),
);

/**
 * Verbs that are seldom a product's nouns, in their base form: a phrase
 * starting or ending with one (or its `-s`, `-ed`, `-ing` form) is no noun
 * phrase (`send receipt`, `receipt fails`). Words that are as often nouns
 * (`email`, `refund`, `redirect`, `charge`, `release`) are left out.
 */
export const VERBS = new Set(
  `accept add allow appear apply approve ask assign attach avoid become begin
break bump bring buy calculate call cancel catch cause choose clean click close come
complete compute confirm contain cost crash create deny depend deploy detach
disable display drag enable ensure enter exclude expect expose extract fail
fetch find finish fix follow forget freeze generate give go hang happen handle
hide hit implement improve include introduce lead leave load look lose mean
migrate miss move notify offer open pass pay pick prefer press prevent put
reach read receive refactor remember remove rename render replace require
resolve retrieve return revert rework run say select sell send set show
simplify skip solve start stop submit succeed take tap tell throw tweak unlink
unset upgrade validate verify wrap write`.split(/\s+/),
);

/** Past forms that don't end in `-ed`. */
export const IRREGULAR_VERBS = new Set(
  `became began broke broken brought bought caught chose chosen came did done
forgot forgotten found froze frozen gave given went gone hung led left lost
meant paid put ran read said sent set shown showed sold took taken told threw
thrown wrote written`.split(/\s+/),
);

/** Words ending in `-ed` that aren't past forms. */
export const NOT_PAST = new Set([
  'bed',
  'embed',
  'feed',
  'hundred',
  'need',
  'red',
  'seed',
  'shed',
  'speed',
]);

/**
 * Modifiers that never begin or end a concept on their own: `separate`
 * in `separate travel protection email`.
 */
export const LOOSE_MODIFIERS = new Set(
  `across additional along available behind beyond certain correct current
different empty entire existing extra full whole large small big huge tiny
long short multiple single separate simple specific various possible proper
right wrong old first second third last previous following instead`.split(
    /\s+/,
  ),
);

/** Nouns too general to be a concept alone: `issue`, `user`. */
export const GENERIC_NOUNS = new Set(
  `bug bugs case cases change changes customer customers default detail details error
errors example examples fix fixes idea ideas info information issue issues
item items note notes part parts problem problems question questions request
requests second seconds minute minutes hour hours stuff story stories task tasks
ticket tickets user users work`.split(/\s+/),
);
