import suspectVoices from '../../data/suspectVoices.json'
import type { Lang } from '../../i18n'

/** The fixed lines a suspect says around an accusation. */
export interface VoiceLines {
  /** Their answer to 「犯人はあなただ！」 */
  accused: string
  /** When the detective backs off an accusation that didn't land (one is picked at random) */
  exasperated: string[]
  /** The confession, just before the ending */
  confess: string
}

const GENERIC: Record<Lang, VoiceLines> = {
  ja: {
    accused: '……なぜそう思うんですか？',
    exasperated: [
      '……気は済みましたか、探偵さん。',
      '証拠もなく人を疑うものではありませんよ。',
      'まったく……時間の無駄というものです。',
    ],
    confess: '……もう、ごまかせないみたいですね。……私が、やりました。',
  },
  en: {
    accused: '…Why would you think that?',
    exasperated: [
      '…Are you quite satisfied, Detective?',
      'One should not accuse people without evidence.',
      'Honestly… what a waste of time.',
    ],
    confess: "……There's no point pretending anymore. …I did it.",
  },
}

/** Each suspect has their own way of speaking in these lines (gender, manner);
 *  the generic lines are only the fallback for a suspect without an entry (`own` false: a scenario
 *  without lines of its own, whose ids may coincide with another scenario's). */
export function voiceLinesFor(suspectId: string, lang: Lang, own: boolean): VoiceLines {
  const lines = (suspectVoices as Record<string, Partial<Record<Lang, VoiceLines>>>)[suspectId]?.[lang]
  return (own ? lines : undefined) ?? GENERIC[lang]
}
