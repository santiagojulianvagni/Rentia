import NoBrowserTranslate from '../../components/no-browser-translate';

export default function PanelLayout({children}:{children:React.ReactNode}) { return <>{children}<NoBrowserTranslate/></>; }
