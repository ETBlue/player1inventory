// The one name field of the tag, tag type, vendor and recipe forms, in the
// app language (catalog names, plan task D.5; design *The form*, D5).
//
// Each test runs in a TW app with a row that has both names, so a form that
// edits the mirror, or that sends only `{ tw: … }`, fails.
import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RecipeInfoForm } from '@/components/recipe/RecipeInfoForm'
import { TagInfoForm } from '@/components/tag/TagInfoForm'
import { TagTypeInfoForm } from '@/components/tag/TagTypeInfoForm'
import { VendorInfoForm } from '@/components/vendor/VendorInfoForm'
import i18n from '@/i18n'
import type { Recipe, Tag, TagType, Vendor } from '@/types'
import { TagColor } from '@/types'

const tagType: TagType = {
  id: 'type-1',
  name: 'Category',
  names: { en: 'Category', tw: '類別' },
  color: TagColor.blue,
}
const tag: Tag = {
  id: 'tag-1',
  name: 'Dairy',
  names: { en: 'Dairy', tw: '乳製品' },
  typeId: 'type-1',
}
const vendor: Vendor = {
  id: 'vendor-1',
  name: 'Costco',
  names: { en: 'Costco', tw: '好市多' },
  createdAt: new Date(),
}
const recipe: Recipe = {
  id: 'recipe-1',
  name: 'Pancakes',
  names: { en: 'Pancakes', tw: '鬆餅' },
  items: [],
  createdAt: new Date(),
  updatedAt: new Date(),
}

const SAVE = /存檔/

async function retype(text: string) {
  const user = userEvent.setup()
  const field = screen.getByRole('textbox', { name: '名稱' })
  await user.clear(field)
  await user.type(field, text)
  await user.click(screen.getByRole('button', { name: SAVE }))
}

beforeEach(async () => {
  await i18n.changeLanguage('tw')
})

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('the one name field in a TW app (D.5)', () => {
  it('user edits the TW vendor name and keeps the EN name', async () => {
    const onSave = vi.fn()
    render(<VendorInfoForm vendor={vendor} onSave={onSave} />)
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveValue('好市多')
    await retype('好市多量販')
    expect(onSave).toHaveBeenCalledWith({
      name: '好市多量販',
      names: { en: 'Costco', tw: '好市多量販' },
    })
  })

  it('user edits the TW recipe name and keeps the EN name', async () => {
    const onSave = vi.fn()
    render(<RecipeInfoForm recipe={recipe} onSave={onSave} />)
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveValue('鬆餅')
    await retype('厚鬆餅')
    expect(onSave).toHaveBeenCalledWith({
      name: '厚鬆餅',
      names: { en: 'Pancakes', tw: '厚鬆餅' },
    })
  })

  it('user edits the TW tag name and keeps the EN name', async () => {
    const onSave = vi.fn()
    render(
      <TagInfoForm
        tag={tag}
        tagTypes={[tagType]}
        parentOptions={[]}
        onSave={onSave}
      />,
    )
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveValue('乳製品')
    await retype('奶製品')
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: '奶製品',
        names: { en: 'Dairy', tw: '奶製品' },
      }),
    )
  })

  it('user edits the TW tag type name and keeps the EN name', async () => {
    const onSave = vi.fn()
    render(<TagTypeInfoForm tagType={tagType} onSave={onSave} />)
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveValue('類別')
    await retype('分類')
    expect(onSave).toHaveBeenCalledWith({
      name: '分類',
      names: { en: 'Category', tw: '分類' },
      color: TagColor.blue,
    })
  })

  it('user sees an empty field with the EN name as placeholder, and it is not a change', async () => {
    // Given a vendor with an EN name only
    render(
      <VendorInfoForm
        vendor={{ ...vendor, names: { en: 'Costco' } }}
        onSave={vi.fn()}
      />,
    )
    // A combobox since plan PR M2c: the empty TW name has a template
    // proposal (好市多), in a dropdown that opens on a click. Since plan PR
    // M2b it shows once the rejected proposals have loaded (a moment later)
    const field = await screen.findByRole('combobox', { name: '名稱' })
    expect(field).toHaveValue('')
    expect(field).toHaveAttribute('placeholder', 'Costco')
    // The empty field is no error (the vendor has a name) and no change
    expect(screen.queryByText('此欄位為必填。')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: SAVE })).toBeDisabled()
  })

  it('user empties the TW name and the EN name stays', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<RecipeInfoForm recipe={recipe} onSave={onSave} />)
    await user.clear(screen.getByRole('textbox', { name: '名稱' }))
    // The field now shows the EN name as its placeholder
    expect(screen.getByRole('textbox', { name: '名稱' })).toHaveAttribute(
      'placeholder',
      'Pancakes',
    )
    await user.click(screen.getByRole('button', { name: SAVE }))
    expect(onSave).toHaveBeenCalledWith({
      name: 'Pancakes',
      names: { en: 'Pancakes' },
    })
  })

  it('user cannot save a name that is empty in every language', async () => {
    const user = userEvent.setup()
    render(
      <TagInfoForm
        tag={{ ...tag, names: { tw: '乳製品' } }}
        tagTypes={[tagType]}
        parentOptions={[]}
        onSave={vi.fn()}
      />,
    )
    await user.clear(screen.getByRole('textbox', { name: '名稱' }))
    expect(screen.getByText('此欄位為必填。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: SAVE })).toBeDisabled()
  })
})
