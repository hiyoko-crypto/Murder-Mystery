/** The steps of a generation, in the order the API goes through them (its `stage` values). */
export const STAGES: { id: string; ja: string; en: string }[] = [
  { id: 'foundation', ja: '事件と登場人物を決める', en: 'The crime and the cast' },
  { id: 'relationships', ja: '人間関係と証拠を配置する', en: 'Relationships and evidence' },
  { id: 'suspects', ja: '容疑者の秘密を決める', en: 'What each suspect hides' },
  { id: 'solution', ja: '真相と決め手を組み立てる', en: 'The truth and its proof' },
  { id: 'validating', ja: '推理で解けるか確かめる', en: 'Checking it can be solved' },
  { id: 'saving', ja: '事件ファイルに綴じる', en: 'Filing the case' },
]
