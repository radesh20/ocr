import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, FileText, Trash2, CheckCircle, AlertTriangle, XCircle } from 'lucide-react';

export default function Dashboard() {
  const navigate = useNavigate();
  const [invoices, setInvoices] = useState([]);

  useEffect(() => {
    const history = JSON.parse(localStorage.getItem('poc_history') || '[]');
    setInvoices(history);
  }, []);

  const clearHistory = () => {
    localStorage.removeItem('poc_history');
    setInvoices([]);
  };

  const total = invoices.length;
  const passed = invoices.filter(i => i.status === 'PASS').length;
  const inquiries = invoices.filter(i => i.status === 'INQUIRY').length;
  const returned = invoices.filter(i => i.status === 'RETURN').length;

  const getStatusBadge = (status) => {
    if (status === 'PASS') return <span className="bg-green-100 text-green-700 text-xs font-bold px-3 py-1 rounded-full">PASS</span>;
    if (status === 'INQUIRY') return <span className="bg-yellow-100 text-yellow-700 text-xs font-bold px-3 py-1 rounded-full">INQUIRY</span>;
    return <span className="bg-red-100 text-red-700 text-xs font-bold px-3 py-1 rounded-full">RETURN</span>;
  };
  
  const handleDownloadPassed = () => {
    const passedInvoices = invoices.filter(i => i.status === 'PASS');
    if (passedInvoices.length === 0) {
      alert("No passed invoices available to download.");
      return;
    }

    // Create a clean JSON file of the passed data
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(passedInvoices, null, 2));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", `sony_passed_invoices_${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  };

  return (
    <div className="p-8 max-w-[1400px] mx-auto">
      <div className="flex justify-between items-start mb-8 border-b border-gray-200 pb-6">
        <div>
          <p className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-1">AP Invoice Payment Standard</p>
          <h1 className="text-3xl font-extrabold text-gray-900">Validation Queue</h1>
        </div>
        <button onClick={() => navigate('/validate')} className="bg-blue-600 text-white px-6 py-3 rounded-lg text-sm font-bold flex items-center gap-2 hover:bg-blue-700 shadow-sm transition-colors">
          <Plus className="w-5 h-5" /> Process New Invoice
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-4 gap-4 mb-8">
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm border-l-4 border-l-blue-500">
          <p className="text-sm font-bold text-gray-500 uppercase">Total Processed</p>
          <p className="text-3xl font-extrabold text-gray-900 mt-1">{total}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm border-l-4 border-l-green-500">
          <p className="text-sm font-bold text-gray-500 uppercase flex items-center gap-1"><CheckCircle className="w-4 h-4 text-green-500"/> PASS</p>
          <p className="text-3xl font-extrabold text-gray-900 mt-1">{passed}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm border-l-4 border-l-yellow-500">
          <p className="text-sm font-bold text-gray-500 uppercase flex items-center gap-1"><AlertTriangle className="w-4 h-4 text-yellow-500"/> INQUIRY (HITL)</p>
          <p className="text-3xl font-extrabold text-gray-900 mt-1">{inquiries}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm border-l-4 border-l-red-500">
          <p className="text-sm font-bold text-gray-500 uppercase flex items-center gap-1"><XCircle className="w-4 h-4 text-red-500"/> RETURN</p>
          <p className="text-3xl font-extrabold text-gray-900 mt-1">{returned}</p>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
        
        {/* Table Toolbar (Now with the Download Button) */}
        <div className="bg-gray-50 p-4 border-b border-gray-200 flex justify-between items-center">
          <h2 className="font-bold text-gray-700">Recent Validations</h2>
          <div className="flex gap-4">
            
            {/* DOWNLOAD BUTTON */}
            <button 
              onClick={handleDownloadPassed} 
              className="text-xs bg-green-50 text-green-700 border border-green-200 px-3 py-1.5 rounded hover:bg-green-100 font-semibold transition-colors flex items-center gap-1"
            >
              <FileText className="w-3 h-3" /> Download Passed
            </button>
            
            {invoices.length > 0 && (
              <button onClick={clearHistory} className="text-xs text-red-500 hover:text-red-700 flex items-center gap-1 font-semibold">
                <Trash2 className="w-3 h-3" /> Clear History
              </button>
            )}
          </div>
        </div>

        {invoices.length === 0 ? (
          <div className="p-16 text-center">
            <h3 className="text-lg font-bold text-gray-900">No invoices processed yet</h3>
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-white text-xs text-gray-500 uppercase tracking-wider border-b border-gray-200">
                <th className="p-4 font-bold">Document</th>
                <th className="p-4 font-bold">Date</th>
                <th className="p-4 font-bold">Extracted Vendor</th>
                <th className="p-4 font-bold">Overall Status</th>
                <th className="p-4 font-bold">Failed Rules</th>
                <th className="p-4 font-bold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm">
              {invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-gray-50 transition-colors">
                  <td className="p-4"><p className="font-bold text-gray-900">{inv.id}</p><p className="text-xs text-gray-500">{inv.filename}</p></td>
                  <td className="p-4 text-gray-600">{inv.date}</td>
                  <td className="p-4 text-gray-800 font-medium">{inv.vendor}</td>
                  <td className="p-4">{getStatusBadge(inv.status)}</td>
                  <td className="p-4 text-red-600 font-semibold">{inv.failedRules}</td>
                  <td className="p-4 text-right">
                    <button 
                      onClick={() => navigate(`/report/${inv.id}`)}
                      className="border border-gray-300 bg-white text-gray-700 text-xs px-4 py-2 rounded shadow-sm hover:bg-blue-50 hover:text-blue-600 font-semibold"
                    >
                      View Report
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}