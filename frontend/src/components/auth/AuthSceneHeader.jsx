import { LanguageSwitcher } from './LanguageSwitcher'
import { useLanguage } from '@/contexts/LanguageContext'

export function AuthSceneHeader() {
  const { t } = useLanguage()

  return (
    <header>
      <div className="login-brand">
        <svg viewBox="0 0 48 64" aria-hidden="true">
          <path fill="#1054ed" d="M24 1C15 15 1 30 1 41a23 23 0 0 0 46 0C47 30 33 15 24 1Z"/>
          <path stroke="white" strokeWidth="7" d="M24 29v23M13 40.5h22"/>
        </svg>
        <div><strong>Diabetes Expert System</strong>{t('auth.clinicalSubtitle', 'Clinical decision support')}</div>
      </div>
      <LanguageSwitcher className="login-language" />
    </header>
  )
}
