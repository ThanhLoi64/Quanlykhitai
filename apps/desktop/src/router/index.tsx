import {
  Routes,
  Route
} from "react-router-dom";


import Login from "../pages/Login";
import Dashboard from "../pages/Dashboard";
import DashboardCategory from "../pages/DashboardCategory";
import Products from "../pages/Products";
import Categories from "../pages/Categories";
import Log from "../pages/Log";
import Layout from "../components/Layout";
import AdminLayout from "../components/AdminLayout";
import ProtectedRoute from "./ProtectedRoute";
import ProductDetail from "../pages/ProductDetail";
import Registration from "../pages/Registration";
import CollectiveRegistration from "../pages/CollectiveRegistration";
import Owner from "../pages/Owner";
import Inventory from "../pages/Inventory";
import Export from "../pages/Export";
import ApprovalHistory from "../pages/ApprovalHistory";
import Warehouse from "../pages/Warehouse";
import BrockenWhatching from "../pages/BrockenWatching";
import Information from "../pages/Infomation";
import ChildAccounts from "../pages/ChildAccounts";
import WeaponSearch from "../pages/WeaponSearch";
import AdvancedWeaponSearch from "../pages/AdvancedWeaponSearch";
import Ammunition from "../pages/Ammunition";
import AdminPage from "../pages/AdminPage";
import AdminAccounts from "../pages/AdminAccounts";
import AdminHierarchy from "../pages/AdminHierarchy";
import AdminApiExplorer from "../pages/AdminApiExplorer";
import ChangePassword from "../pages/ChangePassword";



export default function Router(){

return (

  <Routes>

    <Route path="/" element={<Login />} />

    <Route element={<ProtectedRoute />}>

      <Route path="/change-password" element={<ChangePassword />} />

      <Route element={<Layout />}>

        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/dashboard/category" element={<DashboardCategory />} />

        <Route path="/products" element={<Products />} />

        <Route path="/categories" element={<Categories />} />

        <Route path="/products/:id" element={<ProductDetail />} />

        <Route path="/registrations" element={<Registration />} />
        <Route
          path="/collective-registrations"
          element={<CollectiveRegistration />}
        />

        <Route path="/owners" element={<Owner />} />

        <Route path="/inventory" element={<Inventory />} />
        <Route path="/inventory/ammunition" element={<Ammunition />} />
        <Route path="/exports" element={<Export />} />
        <Route path="/exports/ammunition" element={<Export />} />
        <Route path="/approval-history" element={<ApprovalHistory />} />
        <Route path="/warehouses" element={<Warehouse />} />
        <Route path="/logs" element={<Log />} />
        <Route path="/broken-watching" element={<BrockenWhatching />} />
        <Route path="/about" element={<Information />} />
        <Route path="/child-accounts" element={<ChildAccounts />} />
        <Route path="/weapon-search" element={<WeaponSearch />} />
        <Route path="/weapon-search/advanced" element={<AdvancedWeaponSearch />} />
      </Route>

      <Route element={<AdminLayout />}>
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/accounts" element={<AdminAccounts />} />
        <Route path="/admin/hierarchy" element={<AdminHierarchy />} />
        <Route path="/admin/api-explorer" element={<AdminApiExplorer />} />
      </Route>

    </Route>

  </Routes>

)

}