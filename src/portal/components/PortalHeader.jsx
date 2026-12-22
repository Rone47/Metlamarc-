import { useAuth } from '../context/auth-context'
import { BrandLogo } from './BrandMark'

function PortalHeader({ tag }) {
  const { profile, user, signOut } = useAuth()

  return (
    <header className="portal-header">
      <div className="portal-header-brand">
        <a href="/" aria-label="Metlamarc Group website" style={{ textDecoration: 'none' }}>
          <BrandLogo tone="dark" />
        </a>
        <span className="portal-header-tag">{tag}</span>
      </div>
      <div className="portal-header-user">
        <a className="portal-home-link" href="/">
          Main site
        </a>
        <span>{profile?.full_name || user?.email}</span>
        <button className="portal-signout" type="button" onClick={signOut}>
          Sign out
        </button>
      </div>
    </header>
  )
}

export default PortalHeader
