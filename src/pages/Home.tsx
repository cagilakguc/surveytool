import { useEffect } from "react"
import { useTranslation } from "../i18n/language"
import Navbar from "../components/Navbar"
import Hero from "../components/Hero"
import Features from "../components/Features"
import Footer from "../components/Footer"

export default function Home() {
  const tr = useTranslation()
  useEffect(() => {
    const previous = document.title
    document.title = tr("SurveyTool.io | Browser-Based Surveying Tools")
    return () => { document.title = previous }
  }, [tr])
  return (
    <>
      <Navbar />
      <Hero />
      <Features />
      <Footer />
    </>
  )
}
