import type { ReactNode } from 'react'
import type { ResolvedDesign } from '../../resume/design/resolve'
import { contactEntries } from '../../resume/model/printable'
import type { Block, EntryBlock, Resume, TextItem } from '../../resume/model/types'
import { fieldIds } from './focus'
import type { BreakRule } from './pages'
import styles from './Sheet.module.css'

/** How a part behaves at a page end, and the editor field that shows it (see pages.ts). */
const breakAs = (rule: BreakRule, field: string) => ({ 'data-break': rule, 'data-for': field })

/**
 * The resume exactly as it will print: no placeholders, no controls.
 * Expects a printable resume (see printableResume).
 */
export function ResumePreview({ resume, design }: { resume: Resume; design: ResolvedDesign }) {
  const { basics, sections } = resume
  const contacts = contactEntries(basics)
  const datesBeside = design.template.entry.datePlacement === 'beside'

  return (
    <>
      <header className={styles.header} {...breakAs('keep', fieldIds.basics('name'))}>
        {basics.photo && <img className={styles.photo} src={basics.photo} alt="" />}
        <div className={styles.identity}>
          {basics.name && <h2 className={styles.name}>{basics.name}</h2>}
          {basics.headline && <p className={styles.headline}>{basics.headline}</p>}
          {contacts.length > 0 && (
            <p className={styles.contacts}>
              {contacts.map((contact) => (
                <span key={contact.key} className={styles.contact}>
                  {contact.text}
                </span>
              ))}
            </p>
          )}
        </div>
        {design.template.header.divider && <div className={styles.divider} />}
      </header>
      {sections.map((section) => (
        <section key={section.id} className={styles.section}>
          <div className={styles.headingBox} {...breakAs('heading', fieldIds.section(section.id))}>
            <h3 className={styles.heading}>{section.title}</h3>
          </div>
          {section.blocks.map((block) => (
            <PreviewBlock key={block.id} block={block} datesBeside={datesBeside} />
          ))}
        </section>
      ))}
    </>
  )
}

function PreviewBlock({ block, datesBeside }: { block: Block; datesBeside: boolean }) {
  switch (block.type) {
    case 'entry':
      return <PreviewEntry entry={block} datesBeside={datesBeside} />
    case 'text':
      return (
        <p className={styles.paragraph} {...breakAs('lines', fieldIds.block(block.id, 'text'))}>
          {block.text}
        </p>
      )
    case 'list':
      return <Bullets items={block.items} />
    case 'tags':
      return (
        <p className={styles.tags} {...breakAs('lines', fieldIds.block(block.id, 'label'))}>
          {block.label && <span className={styles.tagLabel}>{block.label}: </span>}
          {block.items.map((item) => item.text).join(', ')}
        </p>
      )
  }
}

/** The same as in the PDF: it stays at the end of a line, never starts one. */
const SEPARATOR = '\u00a0\u00a0·\u00a0 '

interface PreviewEntryLineProps {
  text: string
  className: string | undefined
  /** The date or place that goes with the text, if the template shows it on the same line. */
  meta: ReactNode
}

function PreviewEntryLine({ text, className, meta }: PreviewEntryLineProps) {
  if (!text && !meta) return null
  return (
    <div>
      {text && <span className={className}>{text}</span>}
      {meta && (
        <span className={styles.entryMeta}>
          {text && SEPARATOR}
          {meta}
        </span>
      )}
    </div>
  )
}

function PreviewEntry({ entry, datesBeside }: { entry: EntryBlock; datesBeside: boolean }) {
  const date = entry.date && <span className={styles.entryDate}>{entry.date}</span>
  const hasHead = Boolean(entry.title || entry.subtitle || entry.date || entry.location)
  return (
    <div className={styles.entry}>
      {/* The PDF keeps these lines together on one page. */}
      {hasHead && (
        <div {...breakAs('keep', fieldIds.block(entry.id, 'title'))}>
          <PreviewEntryLine text={entry.title} className={styles.entryTitle} meta={datesBeside && date} />
          <PreviewEntryLine text={entry.subtitle} className={styles.entrySubtitle} meta={datesBeside && entry.location} />
          {!datesBeside && (entry.date || entry.location) && (
            <div className={styles.entryMetaLine}>
              <span>
                {date}
                {entry.date && entry.location && SEPARATOR}
                {entry.location}
              </span>
            </div>
          )}
        </div>
      )}
      {entry.items.length > 0 && <Bullets items={entry.items} />}
    </div>
  )
}

function Bullets({ items }: { items: readonly TextItem[] }) {
  return (
    <ul className={styles.bullets}>
      {items.map((item) => (
        <li key={item.id} className={styles.bullet} {...breakAs('keep', fieldIds.item(item.id))}>
          <span className={styles.bulletText}>{item.text}</span>
        </li>
      ))}
    </ul>
  )
}
