// @vitest-environment happy-dom

import { act } from 'react'
import { fireEvent } from '@testing-library/react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SshTargetForm } from './SshTargetForm'
import { EMPTY_FORM, type EditingTarget } from '../../../ssh-host-form/ssh-target-draft'

afterEach(() => {
  document.body.innerHTML = ''
})

type RenderProps = {
  open?: boolean
  editingId?: string | null
  form?: EditingTarget
  saving?: boolean
  onSave?: () => void
  onOpenChange?: (open: boolean) => void
  onFormChange?: (updater: (prev: EditingTarget) => EditingTarget) => void
}

async function renderForm(props: RenderProps, root?: Root): Promise<Root> {
  const container = root ? null : document.createElement('div')
  if (container) {
    document.body.appendChild(container)
  }
  const nextRoot = root ?? createRoot(container!)
  await act(async () => {
    nextRoot.render(
      <SshTargetForm
        open={props.open ?? true}
        editingId={props.editingId ?? null}
        form={props.form ?? EMPTY_FORM}
        saving={props.saving ?? false}
        onFormChange={props.onFormChange ?? vi.fn()}
        onSave={props.onSave ?? vi.fn()}
        onOpenChange={props.onOpenChange ?? vi.fn()}
      />
    )
  })
  return nextRoot
}

function button(label: string): HTMLButtonElement {
  const match = Array.from(document.querySelectorAll('button')).find(
    (candidate) => candidate.textContent?.trim() === label
  )
  if (!match) {
    throw new Error(`missing ${label} button`)
  }
  return match
}

describe('SshTargetForm project path prefix', () => {
  it('opens Advanced for a target whose only advanced value is its project prefix', async () => {
    const root = await renderForm({
      editingId: 'devbox',
      form: { ...EMPTY_FORM, host: 'devbox', projectPathPrefix: '/data/src' }
    })

    expect(button('Advanced').getAttribute('data-state')).toBe('open')
    expect(
      document.querySelector<HTMLLabelElement>('label[for="ssh-project-path-prefix"]')?.textContent
    ).toBe('Project path prefix')
    expect(document.querySelector<HTMLInputElement>('#ssh-project-path-prefix')?.value).toBe(
      '/data/src'
    )
    act(() => root.unmount())
  })

  it('reveals the project prefix field when Advanced is expanded for a new target', async () => {
    const root = await renderForm({})

    expect(button('Advanced').getAttribute('data-state')).toBe('closed')
    expect(document.querySelector('#ssh-project-path-prefix')).toBeNull()
    await act(async () => button('Advanced').click())

    const input = document.querySelector<HTMLInputElement>('#ssh-project-path-prefix')
    expect(input).not.toBeNull()
    expect(input?.value).toBe('')
    expect(input?.placeholder).toBe('~ (home folder)')
    expect(input?.disabled).toBe(false)
    act(() => root.unmount())
  })

  it('publishes project prefix edits and protects the changed draft from backdrop dismissal', async () => {
    const baseline = { ...EMPTY_FORM, host: 'devbox', projectPathPrefix: '/data/src' }
    let form: EditingTarget = baseline
    const onFormChange = vi.fn((updater: (prev: EditingTarget) => EditingTarget) => {
      form = updater(form)
    })
    const onOpenChange = vi.fn()
    const root = await renderForm({ editingId: 'devbox', form, onFormChange, onOpenChange })
    const input = document.querySelector<HTMLInputElement>('#ssh-project-path-prefix')
    if (!input) {
      throw new Error('missing project prefix input')
    }

    act(() => fireEvent.change(input, { target: { value: '~/code' } }))

    expect(onFormChange).toHaveBeenCalledOnce()
    expect(form).toEqual({ ...baseline, projectPathPrefix: '~/code' })
    await renderForm({ editingId: 'devbox', form, onFormChange, onOpenChange }, root)
    expect(document.querySelector<HTMLInputElement>('#ssh-project-path-prefix')?.value).toBe(
      '~/code'
    )
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    await act(async () => {
      document.body.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, cancelable: true })
      )
      document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })

    expect(onOpenChange).not.toHaveBeenCalled()
    act(() => root.unmount())
  })

  it('blocks save on an invalid project prefix and shows the error under the reopened field', async () => {
    const onSave = vi.fn()
    const root = await renderForm({
      form: { ...EMPTY_FORM, host: 'devbox', projectPathPrefix: 'code' },
      onSave
    })
    await act(async () => button('Advanced').click())
    expect(button('Advanced').getAttribute('data-state')).toBe('closed')

    await act(async () => button('Add host').click())

    expect(onSave).not.toHaveBeenCalled()
    expect(button('Advanced').getAttribute('data-state')).toBe('open')
    const input = document.querySelector<HTMLInputElement>('#ssh-project-path-prefix')
    expect(input?.getAttribute('aria-invalid')).toBe('true')
    const hint = document.getElementById(input?.getAttribute('aria-describedby') ?? '')
    expect(hint?.textContent).toBe('Project path prefix must start with / or ~')
    act(() => root.unmount())
  })
})
