import "@/App.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import LandingPage from "@/pages/LandingPage";
import AuthPage from "@/pages/AuthPage";
import DashboardLayout from "@/pages/DashboardLayout";
import PropertiesPage from "@/pages/PropertiesPage";
import LeasePage from "@/pages/LeasePage";
import DepositPage from "@/pages/DepositPage";
import ProtocolPage from "@/pages/ProtocolPage";
import UtilitiesPage from "@/pages/UtilitiesPage";
import LettersPage from "@/pages/LettersPage";
import AccountPage from "@/pages/AccountPage";
import RemindersPage from "@/pages/RemindersPage";
import NotaryPackPage from "@/pages/NotaryPackPage";
import RentPage from "@/pages/RentPage";
import RentAnswerPage from "@/pages/RentAnswerPage";
import DepositSettlementPage from "@/pages/DepositSettlementPage";
import PropertyFolderPage from "@/pages/PropertyFolderPage";
import TenantPortalPage from "@/pages/TenantPortalPage";
import ForgotPassword from "@/pages/ForgotPassword";
import ResetPassword from "@/pages/ResetPassword";
import VerifyEmail from "@/pages/VerifyEmail";
import Regulamin from "@/pages/Regulamin";
import PolitykaPrywatnosci from "@/pages/PolitykaPrywatnosci";

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-ground flex items-center justify-center">
        <div className="font-display uppercase tracking-tight text-2xl text-ink animate-pulse">LOKUM.PDF</div>
      </div>
    );
  }
  if (!user) return <Navigate to="/logowanie" replace />;
  return children;
}

function App() {
  return (
    <div className="App">
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/logowanie" element={<AuthPage />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/potwierdz-email" element={<VerifyEmail />} />
            <Route path="/czynsz/odpowiedz" element={<RentAnswerPage />} />
            <Route path="/najemca" element={<TenantPortalPage />} />
            <Route path="/regulamin" element={<Regulamin />} />
            <Route path="/polityka-prywatnosci" element={<PolitykaPrywatnosci />} />
            <Route
              path="/panel"
              element={
                <Protected>
                  <DashboardLayout />
                </Protected>
              }
            >
              <Route index element={<PropertiesPage />} />
              <Route path="lokal/:id" element={<PropertyFolderPage />} />
              <Route path="czynsze" element={<RentPage />} />
              <Route path="umowa" element={<LeasePage />} />
              <Route path="kaucja" element={<DepositPage />} />
              <Route path="protokol" element={<ProtocolPage />} />
              <Route path="rozliczenie-kaucji" element={<DepositSettlementPage />} />
              <Route path="media" element={<UtilitiesPage />} />
              <Route path="pisma" element={<LettersPage />} />
              <Route path="najem-okazjonalny" element={<NotaryPackPage />} />
              <Route path="przypomnienia" element={<RemindersPage />} />
              <Route path="konto" element={<AccountPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
        <Toaster position="top-right" richColors />
      </AuthProvider>
    </div>
  );
}

export default App;