import Header from "@/components/layout/Header";
import { useAuth } from "@/hooks/useAuth";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
const samples = [
    {
        id: "s_python_ml",
        title: "Python Machine Learning Intro",
        tag: "PYTHON",
        color: "bg-blue-600",
        cells: [
            { id: crypto.randomUUID(), language: "python", code: "import numpy as np\nimport pandas as pd\nprint('Hello ML!')" },
        ],
    },
    {
        id: "s_pandas",
        title: "Data Analysis with Pandas",
        tag: "PYTHON",
        color: "bg-blue-600",
        cells: [
            { id: crypto.randomUUID(), language: "python", code: "import pandas as pd\ndf = pd.DataFrame({'a':[1,2,3]})\nprint(df.describe())" },
        ],
    },
    {
        id: "s_cpp_stats",
        title: "C++ Statistical Computing",
        tag: "CPP",
        color: "bg-purple-600",
        cells: [
            { id: crypto.randomUUID(), language: "cpp", code: `#include <bits/stdc++.h>
using namespace std;
int main(){ vector<int> v{1,2,3}; double avg=accumulate(v.begin(),v.end(),0.0)/v.size(); cout<<avg<<"\n"; return 0;}` },
        ],
    },
    {
        id: "s_js_data",
        title: "JavaScript Data Processing",
        tag: "JAVASCRIPT",
        color: "bg-amber-600",
        cells: [
            { id: crypto.randomUUID(), language: "javascript", code: "const arr=[1,2,3]; console.log(arr.map(x=>x*2).join(', '))" },
        ],
    },
];
const defaultNotebook = [
    { id: crypto.randomUUID(), language: "python", code: "print('Hello from Python!')" },
];
export default function Dashboard() {
    const { user, loading } = useAuth();
    const navigate = useNavigate();
    const [query, setQuery] = useState("");
    const inputRef = useRef(null);
    useEffect(() => {
        if (!loading && !user)
            navigate("/auth");
    }, [loading, user, navigate]);
    const filtered = useMemo(() => {
        const q = query.toLowerCase();
        return samples.filter((s) => s.title.toLowerCase().includes(q));
    }, [query]);
    function openNotebook(cells) {
        localStorage.setItem("notebook:default", JSON.stringify(cells));
        navigate("/");
    }
    async function onUpload(file) {
        try {
            const txt = await file.text();
            const data = JSON.parse(txt);
            if (Array.isArray(data)) {
                openNotebook(data);
            }
            else if (Array.isArray(data?.cells)) {
                openNotebook(data.cells);
            }
            else {
                throw new Error("Unsupported file format");
            }
        }
        catch (e) {
            alert(e?.message || String(e));
        }
    }
    if (loading || !user)
        return null;
    return (<div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4">
        <h1 className="mt-6 text-3xl font-bold">Welcome to Colaboratory</h1>
        <p className="mt-2 text-sm text-muted-foreground max-w-3xl">
          Colaboratory is a free notebook environment. Execute Python, C++, and JavaScript code with
          built-in libraries.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button onClick={() => openNotebook(defaultNotebook)} className="rounded-md bg-blue-600 text-white px-4 py-2 text-sm font-medium hover:opacity-90">
            + New notebook
          </button>
          <label className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent cursor-pointer">
            Upload
            <input type="file" accept="application/json,.json" className="hidden" onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            if (f)
                onUpload(f);
        }}/>
          </label>
          <button onClick={() => openNotebook(samples[0].cells)} className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent">
            Open sample notebook
          </button>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <div className="relative">
            <input ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search notebooks" className="w-72 rounded-md border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"/>
          </div>
          <button className="rounded-md border px-3 py-2 text-sm hover:bg-accent">Filter</button>
          <button className="rounded-md border px-3 py-2 text-sm hover:bg-accent">☰</button>
        </div>

        <h2 className="mt-10 mb-3 text-xl font-semibold">Machine Learning Examples</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          {filtered.map((s) => (<div key={s.id} className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="mb-2 text-xs font-medium text-muted-foreground">{s.tag}</div>
              <div className="text-base font-semibold">{s.title}</div>
              <div className="mt-4 flex items-center gap-3">
                <span className={`inline-block h-2 w-2 rounded-full ${s.color}`}/>
                <button onClick={() => openNotebook(s.cells)} className="rounded-md bg-blue-600 text-white px-4 py-2 text-sm font-medium hover:opacity-90">
                  Open Notebook
                </button>
              </div>
            </div>))}
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          <div className="rounded-xl border p-4">
            <h3 className="mb-3 font-semibold">Getting Started with ML</h3>
            <ul className="text-sm space-y-2">
              <li className="font-medium">Python ML</li>
              <li className="text-muted-foreground">NumPy, Pandas, Matplotlib, Scikit-learn</li>
              <li className="font-medium mt-4">C++ Performance</li>
              <li className="text-muted-foreground">Algorithms, numerics, data structures</li>
              <li className="font-medium mt-4">JavaScript Data</li>
              <li className="text-muted-foreground">Node.js data processing and visualization</li>
            </ul>
          </div>
        </div>
      </main>
    </div>);
}
