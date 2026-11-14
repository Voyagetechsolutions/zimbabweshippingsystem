import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

export default function CustomerNoticeComposer() {
  const [draft, setDraft] = useState({ id: crypto.randomUUID(), title: '', message: '', type: 'announcement' });
  const [review, setReview] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState('');

  const publish = async () => {
    if (sending) return;
    setSending(true);
    setResult('');
    try {
      const { data, error } = await supabase.rpc('publish_customer_notice', {
        p_notice_id: draft.id, p_title: draft.title, p_message: draft.message, p_type: draft.type,
      });
      if (error) throw error;
      setResult(`Published to ${data} customer inbox${data === 1 ? '' : 'es'}. Phone alerts are queued for enabled devices.`);
      setReview(false);
      setDraft({ id: crypto.randomUUID(), title: '', message: '', type: draft.type });
    } catch {
      setResult('The request could not be confirmed. Retry publishing this same message.');
    } finally {
      setSending(false);
    }
  };

  return <Card>
    <CardHeader><CardTitle>Customer notifications</CardTitle></CardHeader>
    <CardContent className="max-w-2xl space-y-4">
      <label className="block space-y-1 text-sm">
        <span>Message type</span>
        <select className="block w-full rounded-md border bg-background p-2" value={draft.type} disabled={review}
          onChange={event => setDraft({ ...draft, type: event.target.value })}>
          <option value="announcement">Announcement</option>
          <option value="promotion">Promotion</option>
        </select>
      </label>
      <p className="text-sm text-muted-foreground">{draft.type === 'promotion' ? 'Customers who opted in to promotions will receive this.' : 'All customer accounts will receive this.'}</p>
      <label className="block space-y-1 text-sm">
        <span>Title</span>
        <Input value={draft.title} maxLength={100} disabled={review} onChange={event => setDraft({ ...draft, title: event.target.value })} />
      </label>
      <label className="block space-y-1 text-sm">
        <span>Message</span>
        <Textarea value={draft.message} rows={6} maxLength={4000} disabled={review} onChange={event => setDraft({ ...draft, message: event.target.value })} />
      </label>
      {review ? <div className="space-y-3 rounded-md border p-4">
        <h3 className="font-semibold">{draft.title}</h3>
        <p className="whitespace-pre-wrap break-words text-sm">{draft.message}</p>
        <div className="flex gap-2">
          <Button onClick={() => void publish()} disabled={sending}>{sending ? 'Publishing…' : 'Publish to customers'}</Button>
          <Button variant="outline" onClick={() => setReview(false)} disabled={sending}>Edit message</Button>
        </div>
      </div> : <Button disabled={!draft.title.trim() || !draft.message.trim()} onClick={() => { setResult(''); setReview(true); }}>Preview message</Button>}
      {result && <p role="status" className="text-sm">{result}</p>}
    </CardContent>
  </Card>;
}
