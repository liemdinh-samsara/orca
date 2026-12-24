import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useFieldError } from '@/components/ui/field-error'
import { translate } from '@/i18n/i18n'

export function SshProjectPathPrefixField({
  value,
  disabled,
  error,
  onChange
}: {
  value: string
  disabled: boolean
  error?: string
  onChange: (value: string) => void
}): React.JSX.Element {
  const fieldError = useFieldError(error ?? null)
  return (
    <div className="space-y-1.5">
      <Label htmlFor="ssh-project-path-prefix">
        {translate(
          'auto.components.settings.SshTargetForm.projectPathPrefix',
          'Project path prefix'
        )}
      </Label>
      <Input
        id="ssh-project-path-prefix"
        {...fieldError.props}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        placeholder={translate(
          'auto.components.settings.SshTargetForm.projectPathPrefixPlaceholder',
          '~ (home folder)'
        )}
        spellCheck={false}
      />
      {fieldError.hint}
      <p className="text-[11px] text-muted-foreground">
        {translate(
          'auto.components.settings.SshTargetForm.projectPathPrefixHelp',
          'A project under your home folder on this computer is found at the same path under this prefix, so setting it up on this host takes one click.'
        )}
      </p>
    </div>
  )
}
