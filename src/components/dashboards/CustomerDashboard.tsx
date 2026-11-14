import {recordedInvoicePayments} from '@/utils/customerPayments';

import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Shipment } from '@/types/shipment';
import { Receipt } from '@/types/receipt';
import { formatDate, formatCurrency } from '@/utils/formatters';
import { getInvoicePaymentSummary, isInvoiceSettled } from '@/utils/invoiceTotals';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/EmptyState';
import html2pdf from 'html2pdf.js';
import { useBusinessConfiguration } from '@/hooks/useBusinessConfiguration';
import { PaymentProofUpload } from './PaymentProofUpload';
import { EditBookingDialog } from './EditBookingDialog';
import CollectionWindowDialog from './CollectionWindowDialog';

import { 
  PackageCheck, 
  Receipt as ReceiptIcon, 
  Download, 
  ChevronRight,
  Package,
  MapPin,
  User,
  Phone,
  Mail,
  FileText,
  CreditCard,
  Upload
} from 'lucide-react';

interface CustomQuote {
  id: string;
  phone_number: string;
  description: string;
  category?: string;
  specific_item?: string;
  status: string;
  quoted_amount?: number;
  admin_notes?: string;
  created_at: string;
  updated_at: string;
  user_id?: string;
  name?: string;
  email?: string;
}

const CustomerDashboard: React.FC = () => {
  // Which booking the customer is correcting, if any. The app has let them do
  // this all along; the website sent them to WhatsApp instead.
  const [editingShipmentId, setEditingShipmentId] = useState<string | null>(null);
  const [timeShipmentId, setTimeShipmentId] = useState<string | null>(null);
  const { user } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('shipments');
  const { config: business } = useBusinessConfiguration();

  // Fetch user's shipments
  const fetchShipments = async () => {
    if (!user) return [];
    
    try {
      console.log('Fetching shipments for user ID:', user.id);
      
      const { data, error } = await supabase
        .from('shipments')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
        
      if (error) {
        console.error('Error fetching shipments:', error);
        throw error;
      }
      
      console.log('Fetched shipments:', data);
      return data as Shipment[] || [];
    } catch (error) {
      console.error('Error in fetchShipments:', error);
      return [];
    }
  };

  // Fetch user's receipts
  const fetchReceipts = async () => {
    if (!user) return [];
    
    try {
      console.log('Fetching receipts for user ID:', user.id);
      
      const { data, error } = await supabase
        .from('receipts')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
        
      if (error) {
        console.error('Error fetching receipts:', error);
        throw error;
      }
      
      console.log('Fetched receipts:', data);
      return data as Receipt[] || [];
    } catch (error) {
      console.error('Error in fetchReceipts:', error);
      return [];
    }
  };

  // Fetch user's custom quotes - fixed to properly get all user quotes
  const fetchCustomQuotes = async () => {
    if (!user) return [];
    
    try {
      console.log('Fetching custom quotes for user ID:', user.id);
      
      // First get the user's email from their profile
      const { data: userProfile, error: profileError } = await supabase
        .from('profiles')
        .select('email')
        .eq('id', user.id)
        .single();

      if (profileError) {
        console.error('Error fetching user profile:', profileError);
      }

      const userEmail = userProfile?.email || user.email;
      console.log('User email for matching:', userEmail);

      // Fetch quotes with multiple conditions to ensure we get all user quotes
      const { data, error } = await supabase
        .from('custom_quotes')
        .select('*')
        .or(`user_id.eq.${user.id}${userEmail ? `,email.eq.${userEmail}` : ''}`)
        .order('created_at', { ascending: false });
        
      if (error) {
        console.error('Error fetching custom quotes:', error);
        throw error;
      }
      
      console.log('Fetched custom quotes:', data);
      return data as CustomQuote[] || [];
    } catch (error) {
      console.error('Error in fetchCustomQuotes:', error);
      return [];
    }
  };

  const { data: shipments, isLoading: isLoadingShipments, refetch: refetchShipments } = useQuery({
    queryKey: ['customerShipments', user?.id],
    queryFn: fetchShipments,
    enabled: !!user?.id,
    refetchInterval: 15000,
  });

  const { data: receipts, isLoading: isLoadingReceipts } = useQuery({
    queryKey: ['customerReceipts', user?.id],
    queryFn: fetchReceipts,
    enabled: !!user?.id
  });

  const { data: customQuotes, isLoading: isLoadingCustomQuotes, refetch: refetchCustomQuotes } = useQuery({
    queryKey: ['customerCustomQuotes', user?.id],
    queryFn: fetchCustomQuotes,
    enabled: !!user?.id,
    refetchInterval: 5000, // Refetch every 5 seconds to get updates
  });

  // Invoices live on the shipment as metadata.invoice — the same shape the
  // customer app reads — so they need no separate fetch. Totals are recomputed
  // here rather than trusting a stored total, which can lag an edited invoice.
  const invoiceRows = React.useMemo(() => {
    const rows = (shipments || [])
      .map((shipment) => {
        const invoice = (shipment.metadata as any)?.invoice;
        if (!invoice || !invoice.invoiceNumber || invoice.deletedAt || !Array.isArray(invoice.items) || invoice.items.length === 0) return null;
        const { total, balance } = getInvoicePaymentSummary(invoice);
        // `settled` is not just balance <= 0: legacy invoices carry a `paid`
        // flag with no itemised payments, and must not read as outstanding.
        return { shipment, invoice, total, balance, settled: isInvoiceSettled(invoice) };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    // Outstanding first, then most recent.
    return rows.sort((a, b) => {
      if (a.settled !== b.settled) return a.settled ? 1 : -1;
      return new Date(b.shipment.created_at).getTime() - new Date(a.shipment.created_at).getTime();
    });
  }, [shipments]);

  const unpaidInvoiceCount = invoiceRows.filter((row) => !row.settled).length;

  // Helper function to generate receipt number
  const getReceiptNumber = (receipt: Receipt) => {
    if (receipt.receipt_number) return receipt.receipt_number;
    
    if (receipt.payment_info && typeof receipt.payment_info === 'object') {
      const paymentInfo = receipt.payment_info as any;
      if (paymentInfo?.receipt_number) return paymentInfo.receipt_number;
    }
    
    return receipt.id.substring(0, 8);
  };

  // Helper function to download receipt as PDF
  const downloadReceipt = (receipt: Receipt) => {
    // Create a receipt template
    const receiptTemplate = `
      <div style="font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; border: 1px solid #eaeaea;">
        <div style="text-align: center; margin-bottom: 20px;">
          <h2 style="color: #333; margin-bottom: 5px;">Zimbabwe Shipping Services</h2>
          <p style="color: #666; margin-top: 0;">Receipt #${getReceiptNumber(receipt)}</p>
        </div>
        
        <div style="margin-bottom: 30px;">
          <table style="width: 100%; border-collapse: collapse;">
            <tr>
              <td style="padding: 10px; border-bottom: 1px solid #eee;">
                <strong>Date:</strong> ${formatDate(receipt.created_at)}
              </td>
              <td style="padding: 10px; border-bottom: 1px solid #eee;">
                <strong>Status:</strong> ${receipt.status || 'Completed'}
              </td>
            </tr>
            <tr>
              <td style="padding: 10px; border-bottom: 1px solid #eee;">
                <strong>Payment Method:</strong> ${receipt.payment_method || 'N/A'}
              </td>
              <td style="padding: 10px; border-bottom: 1px solid #eee;">
                <strong>Amount:</strong> ${receipt.amount ? formatCurrency(receipt.amount, receipt.currency || 'GBP') : 'N/A'}
              </td>
            </tr>
          </table>
        </div>

        <div style="margin-bottom: 30px;">
          <h3 style="color: #333; border-bottom: 1px solid #eee; padding-bottom: 10px;">Shipment Details</h3>
          <table style="width: 100%; border-collapse: collapse;">
            <tr>
              <td style="padding: 10px; border-bottom: 1px solid #eee; width: 50%;">
                <strong>Sender:</strong><br>
                ${receipt.sender_details && typeof receipt.sender_details === 'object' 
                  ? `${(receipt.sender_details as any).name || 'N/A'}<br>
                     ${(receipt.sender_details as any).email || 'N/A'}<br>
                     ${(receipt.sender_details as any).phone || 'N/A'}<br>
                     ${(receipt.sender_details as any).address || 'N/A'}`
                  : 'N/A'}
              </td>
              <td style="padding: 10px; border-bottom: 1px solid #eee; width: 50%;">
                <strong>Recipient:</strong><br>
                ${receipt.recipient_details && typeof receipt.recipient_details === 'object'
                  ? `${(receipt.recipient_details as any).name || 'N/A'}<br>
                     ${(receipt.recipient_details as any).phone || 'N/A'}<br>
                     ${(receipt.recipient_details as any).address || 'N/A'}`
                  : 'N/A'}
              </td>
            </tr>
          </table>
        </div>

        <div style="margin-bottom: 30px;">
          <h3 style="color: #333; border-bottom: 1px solid #eee; padding-bottom: 10px;">Items</h3>
          ${receipt.shipment_details && typeof receipt.shipment_details === 'object'
            ? `<table style="width: 100%; border-collapse: collapse;">
                <tr>
                  <th style="text-align: left; padding: 10px; border-bottom: 1px solid #eee;">Item</th>
                  <th style="text-align: right; padding: 10px; border-bottom: 1px solid #eee;">Details</th>
                </tr>
                ${(receipt.shipment_details as any).includeDrums
                  ? `<tr>
                      <td style="padding: 10px; border-bottom: 1px solid #eee;">Drums</td>
                      <td style="text-align: right; padding: 10px; border-bottom: 1px solid #eee;">
                        Quantity: ${(receipt.shipment_details as any).quantity || 'N/A'}
                      </td>
                    </tr>`
                  : ''}
                ${(receipt.shipment_details as any).includeOtherItems
                  ? `<tr>
                      <td style="padding: 10px; border-bottom: 1px solid #eee;">
                        ${(receipt.shipment_details as any).category || 'Other Items'}
                      </td>
                      <td style="text-align: right; padding: 10px; border-bottom: 1px solid #eee;">
                        ${(receipt.shipment_details as any).specificItem || (receipt.shipment_details as any).description || 'N/A'}
                      </td>
                    </tr>`
                  : ''}
              </table>`
            : '<p>No item details available</p>'}
        </div>

        <div style="text-align: center; margin-top: 40px; font-size: 14px; color: #666;">
          <p>Thank you for choosing Zimbabwe Shipping Services.</p>
          <p>For any queries, please contact us at {business.company.supportEmail}</p>
        </div>
      </div>
    `;

    // Convert HTML to PDF
    const element = document.createElement('div');
    element.innerHTML = receiptTemplate;
    
    const options = {
      margin: 10,
      filename: `receipt-${getReceiptNumber(receipt)}.pdf`,
      image: { type: 'jpeg' as const, quality: 0.98 },
      html2canvas: { scale: 2 },
      jsPDF: { unit: 'mm' as const, format: 'a4', orientation: 'portrait' as const }
    };
    
    html2pdf().from(element).set(options).save();
  };

  // Helper function to display status badge
  const getStatusBadge = (status: string) => {
    const statusLower = status?.toLowerCase() || '';
    
    if (statusLower.includes('delivered')) {
      return <Badge className="bg-green-100 text-green-800 hover:bg-green-200">{status}</Badge>;
    } else if (statusLower.includes('cancelled')) {
      return <Badge className="bg-red-100 text-red-800 hover:bg-red-200">{status}</Badge>;
    } else if (statusLower.includes('booked') || statusLower.includes('booking')) { 
      return <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-200">{status}</Badge>;
    } else {
      return <Badge variant="outline">{status}</Badge>;
    }
  };

  // Helper function to get custom quote status badge
  const getCustomQuoteStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return <Badge variant="outline">Pending</Badge>;
      case 'quoted':
        return <Badge className="bg-blue-100 text-blue-800">Quoted</Badge>;
      case 'accepted':
        return <Badge className="bg-green-100 text-green-800">Accepted</Badge>;
      case 'declined':
        return <Badge variant="destructive">Declined</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  // Handle Pay button click for custom quotes
  const handlePayQuote = (quote: CustomQuote) => {
    if (!quote.quoted_amount) {
      return;
    }

    // Navigate to BookingFormNew with pre-filled data
    const quoteData = {
      quotedAmount: quote.quoted_amount,
      quoteId: quote.id,
      description: quote.description,
      category: quote.category,
      specificItem: quote.specific_item
    };
    
    navigate('/book-shipment', { 
      state: { customQuote: quoteData }
    });
  };

  return (
    <div className="space-y-6">
      <h2 className="text-3xl font-bold tracking-tight">Dashboard</h2>
      <p className="text-muted-foreground">
        Welcome back! Here you can see your shipments, receipts and manage your account.
      </p>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="mb-4">
          <TabsTrigger value="shipments" className="flex items-center gap-2">
            <Package className="h-4 w-4" />
            <span>My Shipments</span>
          </TabsTrigger>
          <TabsTrigger value="receipts" className="flex items-center gap-2">
            <ReceiptIcon className="h-4 w-4" />
            <span>My Receipts</span>
          </TabsTrigger>
          <TabsTrigger value="invoices" className="flex items-center gap-2">
            <FileText className="h-4 w-4" />
            <span>My Invoices</span>
            {unpaidInvoiceCount > 0 && (
              <Badge className="ml-1 bg-amber-100 text-amber-800 hover:bg-amber-100">{unpaidInvoiceCount}</Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="payments" className="flex items-center gap-2">
            <Upload className="h-4 w-4" />
            Payments
          </TabsTrigger>
          <TabsTrigger value="customQuotes" className="flex items-center gap-2">
            <FileText className="h-4 w-4" />
            <span>Custom Quotes</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="shipments" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>My Shipments</CardTitle>
              <CardDescription>View and track your current and past shipments</CardDescription>
            </CardHeader>
            <CardContent>
              {isLoadingShipments ? (
                <div className="min-h-[200px] flex items-center justify-center">
                  <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-zim-green"></div>
                </div>
              ) : shipments && shipments.length > 0 ? (
                <div className="space-y-4">
                  {shipments.map((shipment) => (
                    <div key={shipment.id} className="bg-white p-4 rounded-lg shadow">
                      <div className="flex justify-between items-center mb-2">
                        <div className="flex items-center gap-2">
                          <PackageCheck className="h-5 w-5 text-zim-green" />
                          <h4 className="text-lg font-medium">Tracking #: {shipment.tracking_number}</h4>
                          {getStatusBadge(shipment.status)}
                        </div>
                        <div className="flex items-center gap-3">
                          {['pending', 'confirmed', 'booking confirmed', 'awaiting collection', 'ready for pickup'].includes(String(shipment.status || '').toLowerCase()) ? <button type="button" onClick={() => setTimeShipmentId(shipment.id)} className="text-sm font-medium text-gray-600 hover:text-gray-900">Collection details</button> : null}
                          <button
                            type="button"
                            onClick={() => setEditingShipmentId(shipment.id)}
                            className="text-sm font-medium text-gray-600 hover:text-gray-900"
                          >
                            Edit
                          </button>
                          <Link to={`/shipment/${shipment.id}`} className="text-blue-600 hover:text-blue-800 text-sm font-medium flex items-center">
                            View Details
                            <ChevronRight className="h-4 w-4" />
                          </Link>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <div>
                          <p className="text-sm font-medium text-gray-500">Origin</p>
                          <p className="text-sm truncate">{shipment.origin}</p>
                        </div>
                        <div>
                          <p className="text-sm font-medium text-gray-500">Destination</p>
                          <p className="text-sm truncate">{shipment.destination}</p>
                        </div>
                        <div>
                          <p className="text-sm font-medium text-gray-500">Date</p>
                          <p className="text-sm">{formatDate(shipment.created_at)}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState 
                  icon={<Package className="h-12 w-12 text-gray-400" />}
                  title="No Shipments Yet"
                  description="Book your first shipment to get started"
                  action={
                    <Link to="/book-shipment">
                      <Button>Book a Shipment</Button>
                    </Link>
                  }
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="receipts" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>My Receipts</CardTitle>
              <CardDescription>View and download payment receipts</CardDescription>
            </CardHeader>
            <CardContent>
              {isLoadingReceipts ? (
                <div className="min-h-[200px] flex items-center justify-center">
                  <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-zim-green"></div>
                </div>
              ) : receipts && receipts.length > 0 ? (
                <div className="space-y-4">
                  {receipts.map((receipt) => (
                    <div key={receipt.id} className="bg-white p-4 rounded-lg shadow">
                      <div className="flex justify-between items-center mb-3">
                        <div className="flex items-center gap-2">
                          <ReceiptIcon className="h-5 w-5 text-zim-green" />
                          <h4 className="text-lg font-medium">Receipt #{getReceiptNumber(receipt)}</h4>
                        </div>
                        <Button 
                          onClick={() => downloadReceipt(receipt)} 
                          variant="outline" 
                          size="sm" 
                          className="flex items-center gap-1"
                        >
                          <Download className="h-4 w-4" />
                          Download
                        </Button>
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <div>
                          <p className="text-sm font-medium text-gray-500">Amount</p>
                          <p className="text-sm">
                            {receipt.amount !== undefined 
                              ? formatCurrency(receipt.amount, receipt.currency || 'GBP') 
                              : 'N/A'}
                          </p>
                        </div>
                        <div>
                          <p className="text-sm font-medium text-gray-500">Payment Method</p>
                          <p className="text-sm capitalize">{receipt.payment_method || 'N/A'}</p>
                        </div>
                        <div>
                          <p className="text-sm font-medium text-gray-500">Status</p>
                          <p className="text-sm">{receipt.status || 'N/A'}</p>
                        </div>
                        <div>
                          <p className="text-sm font-medium text-gray-500">Date</p>
                          <p className="text-sm">{formatDate(receipt.created_at)}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState 
                  icon={<ReceiptIcon className="h-12 w-12 text-gray-400" />}
                  title="No Receipts Yet"
                  description="When you make a payment, your receipt will appear here"
                  action={
                    <Link to="/book-shipment">
                      <Button>Book a Shipment</Button>
                    </Link>
                  }
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Invoices come straight off shipment.metadata.invoice — the same field
            the customer app's Billing screen reads and the admin writes when
            publishing. Nothing is transmitted, so there is nothing to fail. */}
        <TabsContent value="invoices" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>My Invoices</CardTitle>
              <CardDescription>
                Invoices for your bookings. Payment is arranged offline — contact us to settle one.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoadingShipments ? (
                <div className="py-8 text-center text-gray-500">Loading invoices…</div>
              ) : invoiceRows.length === 0 ? (
                <EmptyState
                  icon={<FileText className="h-12 w-12 text-gray-400" />}
                  title="No invoices yet"
                  description="Once our team raises an invoice for one of your bookings it appears here and in the mobile app."
                />
              ) : (
                <div className="space-y-3">
                  {invoiceRows.map(({ shipment, invoice, total, balance, settled }) => (
                    <div
                      key={shipment.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border rounded-lg p-4 dark:border-gray-700"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold">{invoice.invoiceNumber || 'Invoice'}</span>
                          {settled ? (
                            <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">Paid</Badge>
                          ) : balance < total ? (
                            <Badge className="bg-blue-100 text-blue-700 hover:bg-blue-100">Part paid</Badge>
                          ) : (
                            <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">Payment due</Badge>
                          )}
                        </div>
                        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                          {shipment.tracking_number || 'Booking'}
                          {invoice.dueDate ? ` · due ${invoice.dueDate}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <div className="text-right">
                          <p className="font-semibold">{formatCurrency(total, invoice.currency || 'GBP')}</p>
                          {!settled && balance > 0.005 && (
                            <p className="text-xs text-amber-700 dark:text-amber-400">
                              {formatCurrency(balance, invoice.currency || 'GBP')} outstanding
                            </p>
                          )}
                        </div>
                        <Button variant="outline" size="sm" asChild>
                          <Link to={`/shipment/${shipment.id}`}>View</Link>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="payments" className="space-y-4">
          <p className="text-sm text-muted-foreground">Before each payment, confirm the recipient, amount and reference with our Accounts team.</p>
          <Card><CardHeader><CardTitle>Recorded payments</CardTitle><CardDescription>Confirmed amounts recorded on your issued invoices. Uploaded proofs awaiting review are shown separately below.</CardDescription></CardHeader><CardContent className="space-y-4">{invoiceRows.length?invoiceRows.map(({shipment,invoice})=><section key={shipment.id} className="rounded-lg border p-3"><h3 className="font-semibold">{invoice.invoiceNumber} · {shipment.tracking_number}</h3>{recordedInvoicePayments(invoice).length?recordedInvoicePayments(invoice).map(p=><p key={p.id} className="text-sm mt-2">{new Intl.NumberFormat(undefined,{style:'currency',currency:invoice.currency||'GBP'}).format(p.amount)} · {p.method} · {p.date?new Date(p.date).toLocaleDateString():'Date not recorded'}{p.reference?` · ${p.reference}`:''}</p>):<p className="text-sm text-muted-foreground mt-2">{invoice.paid?'Marked paid by the office; itemised history unavailable.':'No payments recorded yet.'}</p>}</section>):<p>No issued invoices yet.</p>}</CardContent></Card>


          <PaymentProofUpload />

        </TabsContent>

        <TabsContent value="customQuotes" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Custom Quotes</CardTitle>
              <CardDescription>View your custom quote requests and responses</CardDescription>
            </CardHeader>
            <CardContent>
              {isLoadingCustomQuotes ? (
                <div className="min-h-[200px] flex items-center justify-center">
                  <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-zim-green"></div>
                </div>
              ) : customQuotes && customQuotes.length > 0 ? (
                <div className="space-y-4">
                  {customQuotes.map((quote) => (
                    <div key={quote.id} className="bg-white p-4 rounded-lg shadow">
                      <div className="flex justify-between items-center mb-3">
                        <div className="flex items-center gap-2">
                          <FileText className="h-5 w-5 text-zim-green" />
                          <h4 className="text-lg font-medium">Quote Request</h4>
                          {getCustomQuoteStatusBadge(quote.status)}
                          {quote.quoted_amount && (
                            <Badge variant="secondary">£{quote.quoted_amount}</Badge>
                          )}
                        </div>
                        {quote.status === 'quoted' && quote.quoted_amount && (
                          <Button 
                            onClick={() => handlePayQuote(quote)}
                            className="flex items-center gap-2"
                            size="sm"
                          >
                            <CreditCard className="h-4 w-4" />
                            Pay £{quote.quoted_amount}
                          </Button>
                        )}
                      </div>
                      
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-3">
                        <div>
                          <p className="text-sm font-medium text-gray-500">Description</p>
                          <p className="text-sm">{quote.description}</p>
                        </div>
                        <div>
                          <p className="text-sm font-medium text-gray-500">Date Requested</p>
                          <p className="text-sm">{formatDate(quote.created_at)}</p>
                        </div>
                        {quote.category && (
                          <div>
                            <p className="text-sm font-medium text-gray-500">Category</p>
                            <p className="text-sm">{quote.category}</p>
                          </div>
                        )}
                        {quote.specific_item && (
                          <div>
                            <p className="text-sm font-medium text-gray-500">Specific Item</p>
                            <p className="text-sm">{quote.specific_item}</p>
                          </div>
                        )}
                      </div>

                      {quote.admin_notes && (
                        <div className="mt-3 p-3 bg-blue-50 rounded-md">
                          <p className="text-sm font-medium text-blue-800 mb-1">Admin Response</p>
                          <p className="text-sm text-blue-700">{quote.admin_notes}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState 
                  icon={<FileText className="h-12 w-12 text-gray-400" />}
                  title="No Custom Quotes"
                  description="Request a custom quote for specialized shipping needs"
                  action={
                    <Link to="/book-shipment">
                      <Button>Request Custom Quote</Button>
                    </Link>
                  }
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <CollectionWindowDialog shipmentId={timeShipmentId} onClose={() => setTimeShipmentId(null)} />
      <EditBookingDialog
        shipmentId={editingShipmentId}
        open={Boolean(editingShipmentId)}
        onOpenChange={(open) => { if (!open) setEditingShipmentId(null); }}
        onSaved={() => refetchShipments?.()}
      />
    </div>
  );
};

export default CustomerDashboard;
