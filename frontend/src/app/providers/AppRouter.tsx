import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/widgets/app-shell'
import { CatalogPage } from '@/pages/catalog'
import { PetDetailPage } from '@/pages/pet-detail'
import { AddPetPage } from '@/pages/add-pet'
import { ReportsPage } from '@/pages/reports'
import { AdminPage } from '@/pages/admin'

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/admin" element={<AdminPage />} />
        <Route element={<AppShell />}>
          <Route path="/" element={<CatalogPage />} />
          <Route path="/pets/:id" element={<PetDetailPage />} />
          <Route path="/add-pet" element={<AddPetPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
