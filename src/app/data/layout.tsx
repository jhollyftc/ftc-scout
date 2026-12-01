import { DataGate } from '@/components/DataGate'

export default function Layout({ children }: { children: React.ReactNode }) {
  return <DataGate>{children}</DataGate>
}
