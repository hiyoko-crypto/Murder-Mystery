/** An open spread with nothing on it yet: a short line on the left page, a blank right page. */
export default function EmptySpread({ text }: { text: string }) {
  return (
    <>
      <div className="nb-leaf nb-leaf--left"><p className="nb-empty">{text}</p></div>
      <div className="nb-leaf nb-leaf--right" />
    </>
  )
}
