// auth
import ClerkProviderCustom from "Features/auth/components/ClerkProviderCustom";
import { frFR } from "@clerk/localizations";

// remote containers
import { RemoteTokenDataProvider } from "Features/sync/RemoteTokenDataContext";

// styles
import { ThemeProvider } from "@mui/material/styles";
import { CssBaseline, GlobalStyles } from "@mui/material";
import theme from "Styles/theme";

// redux store
import store from "App/store";
import { Provider } from "react-redux";

// routes

import { Routes, Route } from "react-router-dom";

import OnboardingGate from "Features/onboarding/components/OnboardingGate";
import AuthGate from "Features/auth/components/AuthGate";
import InitGate from "Features/init/components/InitGate";

import MainAppLayout from "./MainAppLayout";
import PageDashboard from "Features/dashboard/components/PageDashboard";
import PageLanding from "Features/init/components/PageLanding";
import PageRemoteContainerRedirect from "Features/sync/components/PageRemoteContainerRedirect";
import PageSignIn from "Features/auth/components/PageSignIn";
import PageOnboarding from "Features/onboarding/components/PageOnboarding";
import PageProjects from "Features/projects/components/PageProjects";
import PageProject from "Features/projects/components/PageProject";
import PageScopes from "Features/scopes/components/PageScopes";
import PageScopeLoader from "Features/scopes/components/PageScopeLoader";

// dexie

import { startDexieSync } from "App/dexieSyncService";
import useNetworkStatus from "Features/auth/hooks/useNetworkStatus";
import usePreventNativeSelectAll from "App/hooks/usePreventNativeSelectAll";
import PageDownloadKrtro from "Features/krtoFile/components/PageDownloadKrto";
import PageDocumentation from "Features/documentation/components/PageDocumentation";

import DialogConfiguration from "Features/scopeConfig/components/DialogConfiguration";
import DialogStarting from "Features/starting/components/DialogStarting";

startDexieSync();

function App({ pca, runningIn }) {
  // auth

  const clerkPublishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
  const isOnline = useNetworkStatus();

  // effects

  usePreventNativeSelectAll();

  // render

  return (
    <RemoteTokenDataProvider>
      <Provider store={store}>
        <ThemeProvider theme={theme}>
          <CssBaseline />
          <GlobalStyles
            styles={{
              html: { overscrollBehaviorY: "contain" },
              body: { overscrollBehaviorY: "contain" },
            }}
          />
          <InitGate>
            <OnboardingGate>
              <ClerkProviderCustom
                key={isOnline ? "online" : "offline"}
                publishableKey={clerkPublishableKey}
                localization={frFR}
              >
                <AuthGate>
                  <Routes>
                    <Route path="/projects" element={<PageProjects />} />
                    <Route
                      path="/projects/:projectId"
                      element={<PageProject />}
                    />
                    <Route path="/scopes" element={<PageScopes />} />
                    <Route
                      path="/scopes/:scopeId"
                      element={<PageScopeLoader />}
                    />
                    <Route path="/" element={<MainAppLayout />} />
                    <Route
                      path="/remote-container-redirect"
                      element={<PageRemoteContainerRedirect />}
                    />

                    <Route path="/landing" element={<PageLanding />} />
                    <Route path="/onboarding" element={<PageOnboarding />} />
                    <Route path="/sign-in" element={<PageSignIn />} />
                    <Route path="/dashboard" element={<PageDashboard />} />
                    <Route
                      path="/download/:mediaId"
                      element={<PageDownloadKrtro />}
                    />
                    <Route
                      path="/documentation"
                      element={<PageDocumentation />}
                    />
                    <Route
                      path="/documentation/*"
                      element={<PageDocumentation />}
                    />
                  </Routes>
                  {/* Single global mount of the full-page Configuration
                      dialog: serves the main app (desktop + mobile), the
                      dashboard and the project/scope selector pages. */}
                  <DialogConfiguration />
                  {/* « Démarrer avec <appName> » full-page dialog, opened from
                      the dashboard. */}
                  <DialogStarting />
                </AuthGate>
              </ClerkProviderCustom>
            </OnboardingGate>
          </InitGate>
        </ThemeProvider>
      </Provider>
    </RemoteTokenDataProvider>
  );
}

export default App;
