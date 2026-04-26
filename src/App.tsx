/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useCallback } from 'react';
import JSZip from 'jszip';
import { 
  FileArchive, 
  Upload, 
  Download, 
  CheckCircle2, 
  AlertCircle, 
  FileCode, 
  RefreshCcw,
  FileText,
  ShieldCheck
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';

interface ProcessedData {
  xmlConsolidated: string;
  chaveNFe: string;
  fileName: string;
}

export default function App() {
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessedData | null>(null);

  const processZip = async (file: File) => {
    setIsLoading(true);
    setError(null);
    setResult(null);

    try {
      const zip = new JSZip();
      const contents = await zip.loadAsync(file);
      
      let nfeXml: string | null = null;
      let protXml: string | null = null;

      // Iterate through files in zip
      for (const [name, zipEntry] of Object.entries(contents.files)) {
        if (zipEntry.dir || !name.toLowerCase().endsWith('.xml')) continue;

        const xmlContent = await zipEntry.async('string');
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(xmlContent, 'text/xml');

        // Check for NFe
        if (xmlDoc.getElementsByTagName('NFe').length > 0) {
          nfeXml = xmlContent;
        }
        // Check for protNFe or retEnviNFe
        else if (xmlDoc.getElementsByTagName('protNFe').length > 0 || xmlDoc.getElementsByTagName('retEnviNFe').length > 0) {
          protXml = xmlContent;
        }
      }

      if (!nfeXml) throw new Error('Arquivo XML da NF-e não encontrado no ZIP.');
      if (!protXml) throw new Error('Arquivo de Autorização (protNFe/retEnviNFe) não encontrado no ZIP.');

      const parser = new DOMParser();
      const nfeDoc = parser.parseFromString(nfeXml, 'text/xml');
      const protDoc = parser.parseFromString(protXml, 'text/xml');

      // Extract NFe tag (raw string to preserve signature)
      const nfeMatch = nfeXml.match(/<NFe[^>]*>[\s\S]*<\/NFe>/);
      if (!nfeMatch) throw new Error('Falha ao extrair a tag <NFe> do XML original.');
      const nfeTag = nfeMatch[0];

      // Extract protNFe tag
      let protNFeTag = '';
      const protNFeElement = protDoc.getElementsByTagName('protNFe')[0];
      if (protNFeElement) {
        protNFeTag = new XMLSerializer().serializeToString(protNFeElement);
      } else {
        const retEnviNFe = protDoc.getElementsByTagName('retEnviNFe')[0];
        const protInside = retEnviNFe?.getElementsByTagName('protNFe')[0];
        if (protInside) {
          protNFeTag = new XMLSerializer().serializeToString(protInside);
        } else {
          throw new Error('Tag <protNFe> não encontrada no arquivo de autorização.');
        }
      }

      // Validation: chNFe
      const chNFe_nfe = nfeDoc.getElementsByTagName('infNFe')[0]?.getAttribute('Id')?.replace('NFe', '');
      
      // chNFe in protNFe is inside infProt
      const infProt = protDoc.getElementsByTagName('infProt')[0];
      const chNFe_prot = infProt?.getElementsByTagName('chNFe')[0]?.textContent;

      if (!chNFe_nfe || !chNFe_prot || chNFe_nfe !== chNFe_prot) {
        throw new Error(`Inconsistência de Chave de Acesso: NF-e (${chNFe_nfe}) vs Protocolo (${chNFe_prot})`);
      }

      // Consolidate
      const consolidated = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe">
${nfeTag}
${protNFeTag}
</nfeProc>`;

      setResult({
        xmlConsolidated: consolidated,
        chaveNFe: chNFe_nfe,
        fileName: `${chNFe_nfe}-procNFe.xml`
      });

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro desconhecido ao processar o arquivo.');
    } finally {
      setIsLoading(false);
    }
  };

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file && file.name.endsWith('.zip')) {
      processZip(file);
    } else {
      setError('Por favor, envie um arquivo .zip válido.');
    }
  }, []);

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processZip(file);
  };

  const downloadXml = () => {
    if (!result) return;
    const blob = new Blob([result.xmlConsolidated], { type: 'text/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = result.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-[#f5f5f5] text-[#1a1a1a] font-sans selection:bg-orange-100">
      <header className="bg-white border-b border-gray-200 py-6 px-4 mb-8">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-orange-500 p-2 rounded-lg">
              <ShieldCheck className="text-white w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-semibold tracking-tight">Consolidador NFF</h1>
              <p className="text-sm text-gray-500">Engenharia de Dados Fiscais</p>
            </div>
          </div>
          <Badge variant="outline" className="font-mono text-[10px] uppercase tracking-wider border-gray-300">
            v4.00 MOC SEFAZ
          </Badge>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 pb-12">
        <AnimatePresence mode="wait">
          {!result ? (
            <motion.div
              key="upload"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
            >
              <Card className="border-dashed border-2 border-gray-200 bg-white/50 backdrop-blur-sm">
                <CardHeader className="text-center pb-2">
                  <CardTitle className="text-2xl font-light">Processar Arquivo NFF</CardTitle>
                  <CardDescription>
                    Arraste o arquivo .zip contendo o XML da nota e o protocolo de autorização.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div
                    onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={onDrop}
                    className={`
                      relative group cursor-pointer
                      flex flex-col items-center justify-center 
                      py-16 px-6 rounded-xl border-2 transition-all duration-300
                      ${isDragging 
                        ? 'border-orange-500 bg-orange-50/50' 
                        : 'border-transparent hover:border-gray-300 hover:bg-gray-50/50'}
                    `}
                    onClick={() => document.getElementById('fileInput')?.click()}
                  >
                    <input
                      id="fileInput"
                      type="file"
                      accept=".zip"
                      className="hidden"
                      onChange={onFileChange}
                    />
                    
                    <div className={`
                      mb-6 p-4 rounded-full transition-transform duration-300
                      ${isDragging ? 'scale-110 bg-orange-100 text-orange-600' : 'bg-gray-100 text-gray-400 group-hover:text-gray-600'}
                    `}>
                      {isLoading ? (
                        <RefreshCcw className="w-12 h-12 animate-spin" />
                      ) : (
                        <FileArchive className="w-12 h-12" />
                      )}
                    </div>

                    <div className="text-center">
                      <p className="text-lg font-medium mb-1">
                        {isLoading ? 'Processando dados...' : 'Clique ou arraste o arquivo ZIP'}
                      </p>
                      <p className="text-sm text-gray-500">
                        Apenas arquivos .zip são suportados
                      </p>
                    </div>
                  </div>

                  {error && (
                    <motion.div 
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="mt-6"
                    >
                      <Alert variant="destructive">
                        <AlertCircle className="h-4 w-4" />
                        <AlertTitle>Erro de Processamento</AlertTitle>
                        <AlertDescription>{error}</AlertDescription>
                      </Alert>
                    </motion.div>
                  )}
                </CardContent>
                <CardFooter className="flex justify-center text-xs text-gray-400 gap-4">
                  <div className="flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Extração zipfile
                  </div>
                  <div className="flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Validação chNFe
                  </div>
                  <div className="flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Preservação de Signature
                  </div>
                </CardFooter>
              </Card>
            </motion.div>
          ) : (
            <motion.div
              key="result"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: 'spring', damping: 20, stiffness: 100 }}
            >
              <div className="grid gap-6">
                <Card className="border-none shadow-sm overflow-hidden">
                  <CardHeader className="bg-white border-b border-gray-100 flex flex-row items-center justify-between space-y-0">
                    <div>
                      <CardTitle className="text-lg font-medium flex items-center gap-2">
                        <CheckCircle2 className="text-green-500 w-5 h-5" />
                        Consolidação Concluída
                      </CardTitle>
                      <CardDescription className="font-mono text-xs mt-1">
                        Chave: {result.chaveNFe}
                      </CardDescription>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => setResult(null)}>
                        <RefreshCcw className="w-4 h-4 mr-2" />
                        Novo Arquivo
                      </Button>
                      <Button size="sm" className="bg-orange-600 hover:bg-orange-700" onClick={downloadXml}>
                        <Download className="w-4 h-4 mr-2" />
                        Download XML
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="p-0">
                    <div className="bg-[#1e1e1e] p-4 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-gray-400 text-xs font-mono">
                        <FileCode className="w-4 h-4" />
                        {result.fileName}
                      </div>
                      <Badge variant="secondary" className="bg-gray-800 text-gray-300 border-none text-[10px]">
                        XML nfeProc
                      </Badge>
                    </div>
                    <ScrollArea className="h-[400px] w-full bg-[#1e1e1e] border-t border-gray-800">
                      <pre className="p-6 text-sm font-mono text-gray-300 leading-relaxed">
                        {result.xmlConsolidated}
                      </pre>
                    </ScrollArea>
                  </CardContent>
                  <CardFooter className="bg-gray-50 border-t border-gray-100 p-6 flex justify-center">
                    <Button 
                      size="lg" 
                      className="bg-orange-600 hover:bg-orange-700 text-white px-8 py-6 text-lg shadow-lg shadow-orange-200 transition-all hover:scale-105 active:scale-95" 
                      onClick={downloadXml}
                    >
                      <Download className="w-6 h-6 mr-3" />
                      Baixar Arquivo XML Consolidado
                    </Button>
                  </CardFooter>
                </Card>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Card className="bg-white border-none shadow-sm">
                    <CardHeader className="pb-2">
                      <CardDescription className="text-[10px] uppercase tracking-wider font-semibold">Integridade</CardDescription>
                      <CardTitle className="text-sm flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-green-500" />
                        Assinatura Preservada
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-xs text-gray-500">A tag &lt;Signature&gt; foi mantida intacta conforme o MOC.</p>
                    </CardContent>
                  </Card>
                  <Card className="bg-white border-none shadow-sm">
                    <CardHeader className="pb-2">
                      <CardDescription className="text-[10px] uppercase tracking-wider font-semibold">Validação</CardDescription>
                      <CardTitle className="text-sm flex items-center gap-2">
                        <FileText className="w-4 h-4 text-blue-500" />
                        Chaves Idênticas
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-xs text-gray-500">A chave da nota coincide com o protocolo de autorização.</p>
                    </CardContent>
                  </Card>
                  <Card className="bg-white border-none shadow-sm">
                    <CardHeader className="pb-2">
                      <CardDescription className="text-[10px] uppercase tracking-wider font-semibold">Padrão</CardDescription>
                      <CardTitle className="text-sm flex items-center gap-2">
                        <FileArchive className="w-4 h-4 text-orange-500" />
                        nfeProc v4.00
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="text-xs text-gray-500">Estrutura gerada seguindo rigorosamente o layout SEFAZ.</p>
                    </CardContent>
                  </Card>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      <footer className="max-w-4xl mx-auto px-4 py-8 border-t border-gray-200">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4 text-center md:text-left">
          <p className="text-xs text-gray-400">
            © {new Date().getFullYear()} Escritório ConFis Serviços Contábeis LTDA. Todos os direitos reservados.
          </p>
          <div className="flex gap-6">
            <a href="#" className="text-xs text-gray-400 hover:text-gray-600 transition-colors">Documentação MOC</a>
            <a href="#" className="text-xs text-gray-400 hover:text-gray-600 transition-colors">Suporte Técnico</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
