import {useState} from 'react';
import CollectionReconciliation from '@/components/admin/CollectionReconciliation';
import { Navigate, Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import FinancialReports from "@/components/admin/FinancialReports";
export default function Reports() {
  const { user } = useAuth();
  const [collections,setCollections]=useState(false);
  if (!user) return <Navigate to="/auth" replace />;
  return (
    <main className="max-w-7xl mx-auto p-6 space-y-5">
      <Link to="/dashboard" className="text-primary">
        ‹ Dashboard
      </Link>
      <div className="flex gap-3"><button onClick={()=>setCollections(false)}>Company reports</button><button onClick={()=>setCollections(true)}>Collection reconciliation</button></div>
      {collections?<CollectionReconciliation/>:<FinancialReports/>}
    </main>
  );
}
