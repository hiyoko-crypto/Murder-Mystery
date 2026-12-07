import { NotebookPen } from 'lucide-react'
import { useCaseNotes } from '../../contexts/caseNotesCtx'
import { useLanguage } from '../../contexts/languageCtx'
import { GoldButton } from '../ui/Noir'
import { playSound } from '../../utils/sound'
import CaseNotebookModal from './CaseNotebookModal'

/** "Case Notebook" button plus the modal it opens. */
export default function NotebookLauncher({ className }: { className?: string }) {
  const { tt } = useLanguage()
  const { isNotebookOpen, openNotebook, closeNotebook } = useCaseNotes()

  return (
    <>
      <GoldButton className={className} label={tt('捜査ノート', 'Case Notebook')} icon={<NotebookPen size={20} />} onClick={() => {
        // the cover being opened: a slower, heavier paper sound
        playSound('paper', { variant: 0, rate: 0.8 })
        openNotebook()
      }} />
      {isNotebookOpen && <CaseNotebookModal onClose={closeNotebook} />}
    </>
  )
}
