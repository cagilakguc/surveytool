import { useTranslation } from "../i18n/language"
export default function NotFound() {
  const tr = useTranslation()
  return (
    <div className="flex min-h-screen items-center justify-center text-4xl font-bold">
      {tr("404 - Page Not Found")}
    </div>
  )
}
