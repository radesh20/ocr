import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle, AlertTriangle, XCircle, ChevronRight } from 'lucide-react';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';

GlobalWorkerOptions.workerSrc = '/node_modules/pdfjs-dist/build/pdf.worker.min.mjs';

export default function ReportScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const imageRef = useRef(null);
  const pdfCanvasRef = useRef(null);
  const pdfContainerRef = useRef(null);

  const [record, setRecord] = useState(null);
  const [activeBox, setActiveBox] = useState(null);
  const [pdfCanvasSize, setPdfCanvasSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const history = JSON.parse(localStorage.getItem('poc_history') || '[]');
    const found = history.find(item => item.id === id);
    if (found) {
      setRecord(found);
    } else {
      alert("Report not found!");
      navigate('/');
    }
  }, [id, navigate]);
  const report = record?.report;
  const isPdfDocument = typeof record?.image === 'string' && record.image.startsWith('data:application/pdf');
  const firstPageInfo = record?.ocr_data?.page_info?.[0];

  useEffect(() => {
    const renderPdf = async () => {
      if (!isPdfDocument || !record?.image || !pdfCanvasRef.current || !pdfContainerRef.current) return;

      const loadingTask = getDocument(record.image);
      const pdf = await loadingTask.promise;
      const page = await pdf.getPage(1);

      const baseViewport = page.getViewport({ scale: 1 });
      const targetWidth = Math.max(300, pdfContainerRef.current.clientWidth - 2);
      const scale = targetWidth / baseViewport.width;
      const viewport = page.getViewport({ scale });

      const canvas = pdfCanvasRef.current;
      const context = canvas.getContext('2d');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;

      await page.render({ canvasContext: context, viewport }).promise;
      setPdfCanvasSize({ width: viewport.width, height: viewport.height });
    };

    renderPdf().catch(() => {
      setPdfCanvasSize({ width: 0, height: 0 });
    });
  }, [isPdfDocument, record?.image]);

  if (!record) return <div className="min-h-screen p-8 bg-gray-50">Loading report...</div>;

  const getBoxStyle = (boxArray) => {
    if (!boxArray || boxArray.length === 0 || !imageRef.current) return { display: 'none' };
    const img = imageRef.current;
    const scaleX = img.width / img.naturalWidth;
    const scaleY = img.height / img.naturalHeight;
    const xs = [boxArray[0], boxArray[2], boxArray[4], boxArray[6]];
    const ys = [boxArray[1], boxArray[3], boxArray[5], boxArray[7]];
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    return {
      position: 'absolute', left: `${minX * scaleX}px`, top: `${minY * scaleY}px`,
      width: `${(maxX - minX) * scaleX}px`, height: `${(maxY - minY) * scaleY}px`,
      border: '3px solid #ef4444', backgroundColor: 'rgba(239, 68, 68, 0.2)',
      transition: 'all 0.3s ease-in-out', pointerEvents: 'none',
    };
  };

  const getPdfBoxStyle = (boxArray) => {
    if (!boxArray || boxArray.length !== 8 || !firstPageInfo || pdfCanvasSize.width === 0 || pdfCanvasSize.height === 0) {
      return { display: 'none' };
    }

    const pageWidth = Number(firstPageInfo.width);
    const pageHeight = Number(firstPageInfo.height);
    if (!pageWidth || !pageHeight) return { display: 'none' };

    const scaleX = pdfCanvasSize.width / pageWidth;
    const scaleY = pdfCanvasSize.height / pageHeight;
    const xs = [boxArray[0], boxArray[2], boxArray[4], boxArray[6]];
    const ys = [boxArray[1], boxArray[3], boxArray[5], boxArray[7]];
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    return {
      position: 'absolute',
      left: `${minX * scaleX}px`,
      top: `${minY * scaleY}px`,
      width: `${(maxX - minX) * scaleX}px`,
      height: `${(maxY - minY) * scaleY}px`,
      border: '3px solid #ef4444',
      backgroundColor: 'rgba(239, 68, 68, 0.2)',
      transition: 'all 0.3s ease-in-out',
      pointerEvents: 'none',
    };
  };

  const getStatusIcon = (status) => {
    if (status === 'PASS') return <CheckCircle className="text-green-500 w-6 h-6" />;
    if (status === 'INQUIRY') return <AlertTriangle className="text-yellow-500 w-6 h-6" />;
    return <XCircle className="text-red-500 w-6 h-6" />;
  };

  return (
    <div className="min-h-screen p-8 max-w-[1600px] mx-auto bg-gray-50">
      <button onClick={() => navigate('/')} className="flex items-center gap-2 text-gray-500 hover:text-gray-900 mb-6 font-semibold transition-colors">
        <ArrowLeft className="w-5 h-5" /> Back to Dashboard
      </button>

      <header className="mb-8 flex justify-between items-end">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Validation Report: {record.id}</h1>
          <p className="text-gray-500">{record.filename} • Processed on {record.date}</p>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* LEFT COLUMN: IMAGE VIEWER */}
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
          <h2 className="text-xl font-semibold mb-4">Invoice Document</h2>
          <div className="relative inline-block border border-gray-200 rounded w-full bg-gray-100 min-h-[400px] flex items-center justify-center">
            {record.image ? (
              <>
                {isPdfDocument ? (
                  <div ref={pdfContainerRef} className="relative w-full min-h-[700px] overflow-auto">
                    <div
                      className="relative mx-auto"
                      style={{
                        width: pdfCanvasSize.width ? `${pdfCanvasSize.width}px` : '100%',
                        height: pdfCanvasSize.height ? `${pdfCanvasSize.height}px` : 'auto',
                      }}
                    >
                      <canvas ref={pdfCanvasRef} className="block rounded" />
                      {activeBox && <div style={getPdfBoxStyle(activeBox)}></div>}
                    </div>
                  </div>
                ) : (
                  <>
                    <img ref={imageRef} src={record.image} alt="Invoice" className="w-full h-auto object-contain" />
                    {activeBox && <div style={getBoxStyle(activeBox)}></div>}
                  </>
                )}
              </>
            ) : (
              <p className="text-gray-400">No image saved for this record.</p>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: REPORT DETAILS */}
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200">
          <h2 className="text-xl font-semibold mb-6">Validation Results</h2>
          
          <div className="bg-gray-50 p-4 rounded-lg border border-gray-100 mb-6">
            <h3 className="text-sm font-bold text-gray-500 uppercase tracking-wider mb-3">Extracted Entities</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-gray-500">Customer (Billed To)</p>
                {/* Added Optional Chaining Here! */}
                <p className="font-semibold text-gray-900">{report?.entities?.CustomerName || 'Unknown'}</p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Vendor (Issuer)</p>
                {/* Added Optional Chaining Here! */}
                <p className="font-semibold text-gray-900">{report?.entities?.VendorName || 'Unknown'}</p>
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold text-gray-500 uppercase tracking-wider mb-3">SOP Audit Checks</h3>
            <div className="space-y-3">
              {/* Added Optional Chaining Here too! */}
              {report?.validation_results?.map((rule) => (
                <div 
                  key={rule.rule_id}
                  onClick={() => {
                    setActiveBox(rule.bounding_box);
                  }}
                  className={`p-4 rounded-lg border cursor-pointer transition-all hover:shadow-md ${activeBox === rule.bounding_box ? 'ring-2 ring-blue-500' : 'border-gray-200'} ${rule.status === 'PASS' ? 'bg-green-50/30' : rule.status === 'INQUIRY' ? 'bg-yellow-50/50' : 'bg-red-50/30'}`}
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-1">{getStatusIcon(rule.status)}</div>
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <h4 className="font-bold text-gray-900">{rule.rule_id}: {rule.rule_name}</h4>
                        <span className={`text-xs font-bold px-2 py-1 rounded-full ${rule.status === 'PASS' ? 'bg-green-100 text-green-700' : rule.status === 'INQUIRY' ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'}`}>{rule.status}</span>
                      </div>
                      <p className="text-sm text-gray-600 mt-1">{rule.reason}</p>
                      {/* NEW: Render Sub-checks if they exist (for AB12, AB13, AB14) */}
                      {rule.sub_checks && rule.sub_checks.length > 0 && (
                        <div className="mt-3 bg-white border border-gray-200 rounded-lg p-3 shadow-inner">
                          <p className="text-xs font-bold text-gray-500 uppercase mb-2 tracking-wider">Required Fields Audit</p>
                          <ul className="space-y-2">
                            {rule.sub_checks.map((sub, idx) => (
                              <li 
                                key={idx} 
                                /* NEW: Click handler for sub-checks */
                                onClick={(e) => {
                                  e.stopPropagation(); // Prevents the parent rule box from overriding this
                                  if (sub.bounding_box && sub.bounding_box.length > 0) {
                                    setActiveBox(sub.bounding_box);
                                  }
                                }}
                                className="flex items-start text-xs text-gray-700 cursor-pointer hover:bg-gray-200 p-1.5 rounded transition-colors"
                              >
                                {sub.status === 'PASS' ? (
                                  <CheckCircle className="w-4 h-4 text-green-500 mr-2 shrink-0" />
                                ) : (
                                  <XCircle className="w-4 h-4 text-red-500 mr-2 shrink-0" />
                                )}
                                <span className={sub.status === 'FAIL' ? 'text-red-700 font-semibold' : 'font-medium'}>
                                  {sub.name}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      
                      {rule.status === 'INQUIRY' && (
                        <div className="mt-3 p-3 bg-white border border-yellow-200 rounded-md">
                          <p className="text-xs font-semibold text-gray-700 mb-2 flex items-center gap-1"><ChevronRight className="w-4 h-4"/> Human-in-the-Loop Required</p>
                          <div className="flex gap-2">
                            <input type="text" placeholder="Resolve inquiry..." className="flex-1 text-sm border border-gray-300 rounded px-2 py-1"/>
                            <button onClick={(e) => { e.stopPropagation(); navigate('/'); }} className="bg-blue-600 text-white text-xs px-3 py-1 rounded hover:bg-blue-700">Override</button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              
              {!report?.validation_results && (
                <p className="text-sm text-gray-500 italic">No validation data found for this record.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
