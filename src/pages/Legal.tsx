import { useLanguage } from "../i18n/language"
import { Link } from "react-router-dom"
import { ArrowLeft } from "lucide-react"
import type { ReactNode } from "react"

import Navbar from "../components/Navbar"
import Footer from "../components/Footer"
import PageSeo from "../components/PageSeo"

/** Change these in one place if your contact details or trading name change. */
export const legal = {
  business: "SurveyTool.io",
  country: "New Zealand",
  email: "support@surveytool.io",
  effective: "15 December 2026",
}

type Doc = "terms" | "privacy" | "refunds"

const titles: Record<Doc, { title: string; description: string }> = {
  terms: { title: "Terms of Service", description: "The terms for using SurveyTool.io, including SurveyTool Pro subscriptions and free trials." },
  privacy: { title: "Privacy Policy", description: "What personal information SurveyTool.io collects, why, where it is stored and your rights under the New Zealand Privacy Act 2020." },
  refunds: { title: "Refund and Cancellation Policy", description: "How to cancel SurveyTool Pro, how the free trial works and when refunds are given." },
}

const Mail = () => <a className="text-cyan-300 hover:underline" href={`mailto:${legal.email}`}>{legal.email}</a>

function Section({ heading, children }: { heading: string; children: ReactNode }) {
  return <section className="mt-10"><h2 className="text-xl font-semibold text-white">{heading}</h2><div className="mt-3 space-y-3 leading-7 text-slate-300 [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1.5">{children}</div></section>
}

function Terms() {
  return <>
    <Section heading="1. About these terms">
      <p>These terms apply when you use {legal.business} (the website at www.surveytool.io, its tools and its downloads). "We" and "us" means {legal.business}, operated from {legal.country}. "You" means the person or business using the site. By using the site or creating an account, you agree to these terms.</p>
    </Section>
    <Section heading="2. Free and paid tools">
      <ul>
        <li><strong>Free for everyone:</strong> CSV/TXT to DXF and Auto Resection (online and as an offline download). You don't need an account for these.</li>
        <li><strong>SurveyTool Pro:</strong> all other tools, unlimited saved projects and files up to 250 MB. Pro needs an account and a paid subscription (or an active free trial).</li>
      </ul>
      <p>We may add, change or remove tools over time. If we remove a major Pro feature, you can cancel and ask for a refund of any unused prepaid period.</p>
    </Section>
    <Section heading="3. Accounts">
      <p>You must give a valid email address and keep your password safe. You're responsible for what happens under your account. One subscription covers one person; please don't share logins.</p>
    </Section>
    <Section heading="4. Free trial">
      <ul>
        <li>New subscribers get a 7-day free trial of SurveyTool Pro. The trial is available once per account.</li>
        <li>You enter a payment card when you start the trial. <strong>If you don't cancel before the 7 days end, your subscription starts automatically and your card is charged</strong> for the plan you chose.</li>
        <li>Cancel any time during the trial from Dashboard → Manage billing and you won't be charged.</li>
      </ul>
    </Section>
    <Section heading="5. Prices, billing and renewal">
      <ul>
        <li>SurveyTool Pro costs US$19 per month or US$190 per year. Customers in New Zealand pay NZ$35 per month or NZ$350 per year. The price you pay is shown at checkout before you confirm.</li>
        <li>Subscriptions renew automatically at the end of each monthly or yearly period until you cancel.</li>
        <li>Payments are processed by Stripe. We never see or store your full card number.</li>
        <li>If we change the price, we'll tell you by email at least 30 days before it applies to your next renewal. You can cancel before then.</li>
        <li>If a payment fails, we may pause Pro access until it's resolved.</li>
      </ul>
    </Section>
    <Section heading="6. Cancellation and refunds">
      <p>You can cancel at any time. See our <Link to="/refunds" className="text-cyan-300 hover:underline">Refund and Cancellation Policy</Link> for details.</p>
    </Section>
    <Section heading="7. Your files and results">
      <p>You keep all rights to the files you use with the site. Most tools process files locally in your browser, and those files are not uploaded to us. Files you choose to save to a project in your dashboard are stored for you as described in our <Link to="/privacy" className="text-cyan-300 hover:underline">Privacy Policy</Link>.</p>
    </Section>
    <Section heading="8. Professional responsibility">
      <p>{legal.business} is a set of calculation and conversion aids. It does not replace professional surveying judgement. <strong>You are responsible for checking all results</strong> (coordinates, levels, volumes, conformance reports, resections and exported drawings) before relying on them for set-out, construction, design, legal boundaries or any other purpose. Always check against independent control and your project specifications.</p>
    </Section>
    <Section heading="9. Acceptable use">
      <p>Don't misuse the site. That includes trying to bypass the paywall or access other users' data, overloading or attacking the service, reselling access, or using it for anything unlawful.</p>
    </Section>
    <Section heading="10. Liability">
      <p>We work hard to make the tools accurate and reliable, but we can't guarantee they are error-free or always available. To the extent the law allows, we are not liable for any indirect or consequential loss (such as lost profit, rework or delays), and our total liability to you for any claim is limited to the amount you paid us in the 12 months before the claim.</p>
      <p>If you use SurveyTool Pro for the purposes of a business, you agree that the Consumer Guarantees Act 1993 and sections 9, 12A, 13 and 14(1) of the Fair Trading Act 1986 do not apply, to the extent the law allows. Nothing in these terms limits any rights you have as a consumer that cannot legally be excluded.</p>
    </Section>
    <Section heading="11. Ending your access">
      <p>We may suspend or close an account that breaks these terms. If we close your account without you being at fault, we'll refund any unused prepaid period.</p>
    </Section>
    <Section heading="12. Changes and governing law">
      <p>We may update these terms. If a change matters, we'll tell you by email or on the site before it takes effect. These terms are governed by New Zealand law, and New Zealand courts have jurisdiction.</p>
    </Section>
    <Section heading="13. Contact">
      <p>Questions about these terms: <Mail />.</p>
    </Section>
  </>
}

function Privacy() {
  return <>
    <Section heading="Summary">
      <ul>
        <li>Most tools process your survey files <strong>locally in your browser</strong>. Those files are not sent to us.</li>
        <li>We collect what we need to run accounts and billing: your email address, your plan and any files you choose to save to a project.</li>
        <li>We don't sell your information or use it for advertising.</li>
      </ul>
      <p>This policy follows the New Zealand Privacy Act 2020.</p>
    </Section>
    <Section heading="What we collect and why">
      <ul>
        <li><strong>Account:</strong> your email address and a securely hashed password, so you can sign in.</li>
        <li><strong>Subscription:</strong> your plan, subscription status and renewal date, and a Stripe customer reference. Card details go directly to Stripe and we never see your full card number.</li>
        <li><strong>Saved projects:</strong> project names and any files you upload to your dashboard. These are private to your account.</li>
        <li><strong>Email preferences.</strong> We store opt-out addresses privately to prevent further marketing. We keep complaint text, a reference and a timestamp to investigate reports. Our <Link className="text-cyan-300 underline" to="/email-preferences">anonymous form</Link> does not request an email address. Leave identifying details out of your report. You can also email abuse@surveytool.io.</li>
        <li><strong>Feedback:</strong> the message you send through the feedback form, and your email address only if you choose to give it.</li>
        <li><strong>Usage statistics:</strong> anonymous page views (without query strings, and not on sign-in or dashboard pages) and simple tool events such as "file imported" or "export prepared", with the file format. These never include your file contents or coordinates. We use them to see which tools are used and to fix problems.</li>
        <li><strong>Technical data:</strong> like any website, our hosting provider receives your IP address and browser details when you visit. For spam protection, the feedback form uses a one-way hash of your IP address that is kept briefly.</li>
      </ul>
    </Section>
    <Section heading="Information stored on your device">
      <p>The site stores settings, local projects and offline data in your browser (local storage and IndexedDB). This stays on your device until you clear it. When you are signed in, a session token is stored so you stay signed in.</p>
    </Section>
    <Section heading="Who else handles your information">
      <p>We use these service providers. Some of them store or process information outside New Zealand, and we choose providers that protect it to standards comparable to the Privacy Act.</p>
      <ul>
        <li><strong>Supabase</strong>: accounts, subscription records, saved project files and feedback (stored in Sydney, Australia).</li>
        <li><strong>Vercel</strong>: website hosting, server functions and page-view analytics (global, including the United States).</li>
        <li><strong>Stripe</strong>: payments, invoices and the billing portal (global).</li>
        <li><strong>Map providers</strong> (OpenFreeMap / OpenStreetMap, Esri, and Google if satellite maps are enabled): when you open a map background, your browser loads map tiles directly from them, so they see your IP address and the map area requested. Your survey data is not sent to them.</li>
      </ul>
    </Section>
    <Section heading="How long we keep it">
      <p>We keep account and project data while your account is open. When you ask us to delete your account, we delete your profile and saved files within 30 days. We keep billing records for 7 years, as New Zealand tax law requires.</p>
    </Section>
    <Section heading="Security">
      <p>Data is encrypted in transit (HTTPS). Database access rules mean each account can read only its own projects and files. No system is perfectly secure, and we'll tell you and the Privacy Commissioner promptly if a privacy breach is likely to cause serious harm.</p>
    </Section>
    <Section heading="Your rights">
      <p>You can ask to see or correct the personal information we hold about you, or ask us to delete your account. Email <Mail /> and we'll respond within 20 working days. If you're not happy with how we handle your request, you can complain to the Office of the Privacy Commissioner at privacy.org.nz.</p>
    </Section>
    <Section heading="Changes">
      <p>If we change this policy in a meaningful way, we'll update the date at the top and tell signed-in users.</p>
    </Section>
  </>
}

function Refunds() {
  return <>
    <Section heading="Cancelling your subscription">
      <ul>
        <li>Cancel any time: sign in, go to <Link to="/dashboard" className="text-cyan-300 hover:underline">Dashboard</Link> → <strong>Manage billing</strong> → <strong>Cancel subscription</strong>. You can also email us and we'll cancel it for you.</li>
        <li>After you cancel, you keep Pro access until the end of the period you've already paid for. You won't be charged again.</li>
        <li>CSV to DXF and Auto Resection stay free after you cancel. Your account and saved projects remain, so you can resubscribe later.</li>
      </ul>
    </Section>
    <Section heading="Free trial">
      <p>If you cancel before your 7-day free trial ends, you won't be charged anything. If you don't cancel, your first payment is taken automatically when the trial ends.</p>
    </Section>
    <Section heading="Refunds">
      <ul>
        <li><strong>Monthly plans:</strong> we don't refund partly used months. Cancelling stops the next renewal.</li>
        <li><strong>Yearly plans:</strong> if you ask within 14 days of a yearly charge (the first one or a renewal), we'll refund it in full. After that, we don't refund the rest of the year, but you keep access until the year ends.</li>
        <li><strong>Mistakes:</strong> if you were charged twice, charged after cancelling, or charged in error, we'll refund the incorrect charge in full.</li>
        <li><strong>Service problems:</strong> if a serious fault on our side stops you from using Pro for a long period and we can't fix it, contact us and we'll offer a fair refund for the affected time.</li>
      </ul>
      <p>Refunds go back to the card you paid with, usually within 5–10 working days depending on your bank. This policy doesn't affect any rights you have under New Zealand consumer law that can't be excluded.</p>
    </Section>
    <Section heading="Changing plans">
      <p>You can switch between monthly and yearly in Manage billing. Stripe adjusts the charge for the time left on your current plan automatically.</p>
    </Section>
    <Section heading="Contact">
      <p>To request a refund or get help with billing, email <Mail /> from the address on your account.</p>
    </Section>
  </>
}

export default function Legal({ doc }: { doc: Doc }) {
  const language = useLanguage()
  const { title, description } = titles[doc]
  const body = doc === "terms" ? <Terms /> : doc === "privacy" ? <Privacy /> : <Refunds />
  return (
    <div className="relative z-10 min-h-screen">
      <PageSeo title={`${title} | SurveyTool.io`} description={description} canonicalUrl={`https://www.surveytool.io/${doc}`} />
      <Navbar />
      <article className="mx-auto max-w-3xl px-6 pb-20 pt-32 lg:px-8">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"><ArrowLeft className="h-4 w-4" /> {language === "tr" ? "Araçlara dön" : "Back to tools"}</Link>
        {language === "tr" && <p className="mt-4 text-sm text-slate-300">Bu belgenin İngilizce sürümü aşağıdadır.</p>}
        <div lang="en">
        <h1 className="mt-6 text-4xl font-bold tracking-tight">{title}</h1>
        <p className="mt-3 text-sm text-slate-400">Effective {legal.effective}</p>
        {body}
        <p className="mt-12 border-t border-white/10 pt-6 text-sm text-slate-400">
          See also: <Link to="/terms" className="text-cyan-300 hover:underline">Terms of Service</Link> · <Link to="/privacy" className="text-cyan-300 hover:underline">Privacy Policy</Link> · <Link to="/refunds" className="text-cyan-300 hover:underline">Refund and Cancellation Policy</Link>
        </p>
        </div>
      </article>
      <Footer />
    </div>
  )
}

