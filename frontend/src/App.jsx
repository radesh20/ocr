import React from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Dashboard from './components/Dashboard';
import ValidationScreen from './components/ValidationScreen';
import ReportScreen from './components/ReportScreen'; // NEW

function App() {
  return (
    <Router>
      <div className="min-h-screen bg-gray-50 font-sans text-gray-800">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/validate" element={<ValidationScreen />} />
          <Route path="/report/:id" element={<ReportScreen />} /> {/* NEW ROUTE */}
        </Routes>
      </div>
    </Router>
  );
}

export default App;