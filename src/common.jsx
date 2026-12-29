import React, { createContext, useContext } from 'react'
import { guestDestination } from './guestLinks'
import fiWhite from '../assets/brand/logos/kolmen-kampuksen-urheiluopisto-logo-valkoinen.svg'
import fiColour from '../assets/brand/logos/kolmen-kampuksen-urheiluopisto-logo.svg'
import enWhite from '../assets/brand/logos/three-campus-sports-institute-logo-white.svg'
import enColour from '../assets/brand/logos/three-campus-sports-institute-logo.svg'
import {
  ArrowRight,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  ArrowUpRight,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Map,
  MapPin,
  MapPinned,
  Home,
  CircleHelp,
  Grid2X2,
  Phone,
  Utensils,
  Coffee,
  Moon,
  CalendarDays,
  Bed,
  ParkingCircle,
  Navigation,
  Bus,
  Globe,
  Mail,
  Flame,
  Trees,
  Waves,
  Wifi,
  Dumbbell,
  Info,
  Ticket,
  Search,
  List,
  Plus,
  Minus,
  Maximize2,
  Layers,
  X,
  Check,
  Sun,
  Clock,
  Accessibility,
  LocateFixed,
  Building2,
  Star,
  Bike,
  Car,
  Heart,
  Luggage,
  ShoppingBag,
  Signpost,
  AlertCircle,
  Settings,
  Files,
  Image as ImageIcon,
  History,
  Eye,
  EyeOff,
  Save,
  Upload,
  LockKeyhole,
  LogOut,
  LogIn,
  CloudSun,
  CigaretteOff,
  Shirt,
  Copy,
  Trash2,
  Smartphone,
  Monitor,
  Palette,
  Languages,
  Grip,
  ExternalLink,
  Menu,
  RotateCcw,
  BookOpen,
  SquarePen,
  House,
  PersonStanding,
} from 'lucide-react'
export const icons = {
  Map,
  MapPin,
  MapPinned,
  Home,
  CircleHelp,
  Grid2X2,
  Phone,
  Utensils,
  Coffee,
  Moon,
  CalendarDays,
  Bed,
  ParkingCircle,
  Navigation,
  Bus,
  Globe,
  Mail,
  Flame,
  Trees,
  Waves,
  Wifi,
  Dumbbell,
  Info,
  Ticket,
  Search,
  List,
  Sun,
  Clock,
  Accessibility,
  LocateFixed,
  Building2,
  Star,
  Bike,
  Car,
  Heart,
  Luggage,
  ShoppingBag,
  Signpost,
  AlertCircle,
  House,
  PersonStanding,
  BookOpen,
  ArrowRight,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  ArrowUpRight,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Plus,
  Minus,
  Maximize2,
  Layers,
  X,
  Check,
  Settings,
  Files,
  Image: ImageIcon,
  History,
  Eye,
  EyeOff,
  Save,
  Upload,
  LockKeyhole,
  LogOut,
  LogIn,
  CloudSun,
  CigaretteOff,
  Shirt,
  Copy,
  Trash2,
  Smartphone,
  Monitor,
  Palette,
  Languages,
  Grip,
  ExternalLink,
  Menu,
  RotateCcw,
  SquarePen,
}
export function Icon({ name, size = 21, ...props }) {
  const El = icons[name] || MapPin
  return <El aria-hidden="true" size={size} strokeWidth={1.85} {...props} />
}
const staffLanguages = { fi: 'FI · Suomi', en: 'EN · English' }
export function readStaffLanguage() {
  try {
    return localStorage.getItem('staff.language') === 'en' ? 'en' : 'fi'
  } catch {
    return 'fi'
  }
}
const languages = { ...staffLanguages, sv: 'SV · Svenska' }
export const guestLanguage = (code) => (Object.hasOwn(languages, code) ? code : 'fi')
// Both guest styles share the hybrid layout, navigation and language controls.
export const guestDesign = 'hybrid'
// The interactive preview shares the read-only guide's published sample assets.
export const assetBase = import.meta.env.MODE === 'phone' ? '/' : import.meta.env.BASE_URL
// The stored path is the original default. Leave staff-uploaded logos alone.
export function standardLogo(lang, design = guestDesign) {
  if (design === 'paper') return lang === 'en' ? enColour : fiColour
  return lang === 'en' ? enWhite : fiWhite
}
export const isStandardLogo = (logo) => logo === '/images/logo.svg' || logo === '/images/logo-color.svg'
export const Guide = createContext()
export const useGuide = () => useContext(Guide)
function BlankPhoto({ lang }) {
  const guide = useGuide()
  return <img className="blank" src={standardLogo(lang ?? guide?.lang)} alt="" />
}
export function Photo({ image, priority = false, alt, children, lang }) {
  return (
    <span className="photo">
      {image ? (
        <img
          alt={alt ?? image.title?.fi ?? ''}
          loading={priority ? 'eager' : 'lazy'}
          src={image.src.startsWith('/images/') ? assetBase + image.src.slice(1) : image.src}
          style={{
            objectPosition: image.x * 100 + '% ' + image.y * 100 + '%',
            transformOrigin: image.x * 100 + '% ' + image.y * 100 + '%',
            transform: 'scale(' + image.zoom + ')',
          }}
        />
      ) : (
        <BlankPhoto lang={lang} />
      )}
      {children}
    </span>
  )
}
export function Lang({ lang, setLang, label = 'Kieli / Language', staff = false }) {
  return (
    <div className="languages" role="group" aria-label={label}>
      {Object.entries(staff ? staffLanguages : languages).map(([code, name]) => (
        <button
          type="button"
          lang={code}
          aria-pressed={lang === code}
          aria-label={name}
          key={code}
          onClick={() => setLang(code)}
        >
          {code.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
// Keep the link and its visible and spoken language cues in sync.
export function guestLink(target, lang) {
  const link = guestDestination(target, lang)
  const code = link.hrefLang
  if (!code || lang === code) return { link }
  const language = code === 'en' ? 'på engelska' : lang === 'sv' ? 'på finska' : 'in Finnish'
  return {
    link,
    language,
    badge: (
      <>
        <span className="link-language" aria-hidden="true">
          {code.toUpperCase()}
        </span>
        <span className="sr-only"> {language}</span>
      </>
    ),
  }
}
export function Action({ target, children, button = false, focusSearch = false, ...props }) {
  const { go, href } = useGuide()
  if (!target) return <div {...props}>{children}</div>
  const internal = /^(page|place|category|topic):/.test(target)
  const link = internal ? href(target) : target
  return (
    <a
      {...props}
      href={link}
      onClick={(e) => {
        if (internal && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
          e.preventDefault()
          go(target, { focusSearch, result: e.currentTarget.dataset.result })
        }
      }}
    >
      {children}
    </a>
  )
}
export async function request(url, body) {
  if (import.meta.env.MODE === 'demo') throw new Error('Read-only guide')
  if (import.meta.env.MODE === 'phone') return (await import('../scripts/phoneData')).request(url, body)
  const upload = body instanceof Blob
  const res = await fetch(
    '/api/' + url,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'X-Guide': 'staff', 'Content-Type': upload ? body.type : 'application/json' },
          body: upload ? body : JSON.stringify(body),
        },
  )
  const val = await res.json()
  if (!res.ok) throw Object.assign(new Error(val.error), { row: val.row })
  return val
}
