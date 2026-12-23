import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, getApiErrorMessage, resolveAssetUrl } from '../api/client.js';
import { Badge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Card } from '../components/Card.jsx';
import { ChangePasswordCard } from '../components/ChangePasswordCard.jsx';
import { Input, Select, Textarea } from '../components/FormFields.jsx';
import { ProfileAvatar } from '../components/ProfileAvatar.jsx';
import { ErrorState, LoadingState, SuccessBanner } from '../components/StateBlocks.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function ParentComplaintsScreen() {
  const queryClient = useQueryClient();
  const [category, setCategory] = useState('safety');
  const [description, setDescription] = useState('');
  const [photoKey, setPhotoKey] = useState(0);
  const [attachment, setAttachment] = useState(null);
  const [banner, setBanner] = useState('');
  const [formError, setFormError] = useState('');
  const [descriptionError, setDescriptionError] = useState('');

  const incidentsQuery = useQuery({
    queryKey: ['parent', 'complaints'],
    queryFn: async () => (await api.get('/incidents', { params: { limit: 20 } })).data.data
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      setFormError('');
      setBanner('');
      const fd = new FormData();
      fd.append('title', description.trim().replace(/\s+/g, ' ').slice(0, 100));
      fd.append('category', category);
      fd.append('severity', 'medium');
      fd.append('description', description);
      if (attachment) fd.append('attachment', attachment);
      return api.post('/incidents', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
    },
    onSuccess: () => {
      setDescription('');
      setAttachment(null);
      setPhotoKey(previous => previous + 1);
      setBanner('Message sent to school.');
      queryClient.invalidateQueries({ queryKey: ['parent', 'complaints'] });
    },
    onError: (err) => setFormError(getApiErrorMessage(err, 'Could not send complaint'))
  });

  const complaints = incidentsQuery.data || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="screen-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="screen-title">Get help</h1>
        </div>
      </div>

      <SuccessBanner message={banner} onDismiss={() => setBanner('')} />
      {formError ? <ErrorState title="Could not send complaint" message={formError} /> : null}

      <Card>
        <h2 style={{ margin: '0 0 12px' }}>Tell the school</h2>
        <form
          noValidate
          onSubmit={event => {
            event.preventDefault();
            if (description.trim().length < 5) {
              setDescriptionError('Tell us what happened (at least 5 characters).');
              return;
            }
            setDescriptionError('');
            submitMutation.mutate();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <Select label="What is the problem?" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="delay">Delay</option>
            <option value="safety">Safety</option>
            <option value="behavior">Driver or student behavior</option>
            <option value="other">Other</option>
          </Select>
          <Textarea
            label="Tell us what happened" minLength={5} maxLength={1000}
            placeholder="Include the bus number, stop, and time if relevant"
            rows={3}
            error={descriptionError}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              if (descriptionError) setDescriptionError('');
            }}
            required
          />
          <div className="field-group">
            <label htmlFor="parent-complaint-photo" className="field-label">
              Add a photo (optional)
            </label>
            <input
              id="parent-complaint-photo"
              key={photoKey} type="file"
              accept="image/jpeg,image/png,image/webp"
              className="field-control"
              onChange={(e) => setAttachment(e.target.files?.[0] || null)}
            />
          </div>
          <Button type="submit" loading={submitMutation.isPending} style={{ alignSelf: 'flex-start' }}>
            Send to school
          </Button>
        </form>
      </Card>

      <Card>
        <h2 style={{ margin: '0 0 12px' }}>Your messages</h2>
        {incidentsQuery.isLoading ? (
          <LoadingState rows={2} label="Loading complaints" />
        ) : incidentsQuery.isError ? (
          <ErrorState
            title="Could not load your complaints"
            message={getApiErrorMessage(incidentsQuery.error)}
            onRetry={() => incidentsQuery.refetch()}
          />
        ) : complaints.length === 0 ? (
          <p style={{ margin: 0, maxWidth: '65ch', color: 'var(--text-secondary)' }}>
            No messages yet.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {complaints.map((item) => (
              <div
                key={item._id}
                style={{
                  padding: 12,
                  borderRadius: 'var(--radius-control)',
                  backgroundColor: 'var(--bg-low)',
                  border: 'var(--border-hairline)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {item.title}
                  </h3>
                  <Badge status={item.status} />
                </div>
                <p style={{ margin: 0, maxWidth: '65ch', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                  {item.description}
                </p>
                {item.attachmentUrl ? (
                  <a
                    href={resolveAssetUrl(item.attachmentUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-action-link"
                    style={{ fontSize: '0.8125rem' }}
                  >
                    View attached photo
                  </a>
                ) : null}
                {item.resolutionNotes ? (
                  <div style={{ fontSize: '0.8125rem', color: 'var(--primary-ink)', fontWeight: 500 }}>
                    Admin response: {item.resolutionNotes}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

export function ParentProfileScreen() {
  const { user, refreshProfile } = useAuth();
  const queryClient = useQueryClient();

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [banner, setBanner] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [nameError, setNameError] = useState('');
  const [childErrors, setChildErrors] = useState({});

  const overviewQuery = useQuery({
    queryKey: ['parent', 'overview'],
    queryFn: async () => (await api.get('/parent/overview')).data.data
  });

  const children = overviewQuery.data?.children || [];
  const [childEdits, setChildEdits] = useState({});

  useEffect(() => {
    setName(user?.name || '');
    setPhone(user?.phone || '');
  }, [user]);

  useEffect(() => {
    const initial = {};
    for (const c of children) {
      initial[c.student._id] = {
        fullName: c.student.fullName || '',
        grade: c.student.grade || '',
        emergencyName: c.student.emergencyContact?.name || '',
        emergencyPhone: c.student.emergencyContact?.phone || '',
        emergencyRelation: c.student.emergencyContact?.relation || 'Parent'
      };
    }
    setChildEdits(initial);
  }, [overviewQuery.data]);

  const saveParentMutation = useMutation({
    mutationFn: async () => {
      setErrorMsg('');
      setBanner('');
      return api.patch('/auth/me', { name, phone });
    },
    onSuccess: async () => {
      await refreshProfile();
      setBanner('Your profile details were updated.');
    },
    onError: (err) => setErrorMsg(getApiErrorMessage(err, 'Could not update profile'))
  });

  const saveChildMutation = useMutation({
    mutationFn: async (studentId) => {
      setErrorMsg('');
      setBanner('');
      const vals = childEdits[studentId];
      if (!vals) throw new Error('Please wait for the child details to load.');
      return api.patch(`/parent/children/${studentId}`, {
        fullName: vals.fullName,
        grade: vals.grade.trim() || undefined,
        emergencyContact: vals.emergencyName.trim() || vals.emergencyPhone.trim() ? {
          name: vals.emergencyName,
          phone: vals.emergencyPhone,
          relation: vals.emergencyRelation
        } : undefined
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['parent', 'overview'] });
      setBanner('Child details were updated.');
    },
    onError: (err) => setErrorMsg(getApiErrorMessage(err, 'Could not update child details'))
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="screen-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="screen-title">Profile</h1>
        </div>
      </div>

      <SuccessBanner message={banner} onDismiss={() => setBanner('')} />
      {errorMsg ? <ErrorState title="Update failed" message={errorMsg} /> : null}

      <Card>
        <h2 style={{ margin: '0 0 14px' }}>My details</h2>
        <div style={{ paddingBottom: 16, marginBottom: 16, borderBottom: 'var(--border-hairline)' }}>
          <ProfileAvatar user={user} size="lg" editable onUpdated={refreshProfile} />
        </div>
        <form
          noValidate
          onSubmit={event => {
            event.preventDefault();
            if (name.trim().length < 2) {
              setNameError('Enter your full name (at least 2 characters).');
              return;
            }
            setNameError('');
            saveParentMutation.mutate();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <Input
            label="Full name"
            value={name}
            error={nameError}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError('');
            }}
            required
          />
          <div>
            <Input label="Email" value={user?.email || ''} disabled />
            <p style={{ margin: '4px 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Contact your school admin to change your account email.
            </p>
          </div>
          <Input label="Phone number" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Button type="submit" loading={saveParentMutation.isPending} style={{ alignSelf: 'flex-start' }}>
            Save my details
          </Button>
        </form>
      </Card>

      {overviewQuery.isLoading && <LoadingState rows={2} label="Getting child details" />}
      {overviewQuery.isError && <ErrorState title="Could not load child details" message={getApiErrorMessage(overviewQuery.error)} onRetry={() => overviewQuery.refetch()} />}
      {children.map(({ student }) => {
        const vals = childEdits[student._id] || {
          fullName: student.fullName || '',
          grade: student.grade || '',
          emergencyName: student.emergencyContact?.name || '',
          emergencyPhone: student.emergencyContact?.phone || '',
          emergencyRelation: student.emergencyContact?.relation || 'Parent'
        };
        const updateField = (field, value) =>
          setChildEdits((prev) => ({
            ...prev,
            [student._id]: { ...vals, [field]: value }
          }));

        const cErr = childErrors[student._id] || {};
        return (
          <details key={student._id} className="school-panel ride-details">
            <summary>{student.fullName} · {student.studentCode}</summary>
            <form
              noValidate
              className="ride-options"
              onSubmit={e => {
                e.preventDefault();
                const nextErrors = {};
                if (vals.fullName.trim().length < 2) nextErrors.fullName = 'Enter the child’s full name (at least 2 characters).';
                if (vals.emergencyPhone.trim() && vals.emergencyName.trim().length < 2) nextErrors.emergencyName = 'Enter an emergency contact name.';
                if (vals.emergencyName.trim() && vals.emergencyPhone.trim().length < 5) nextErrors.emergencyPhone = 'Enter an emergency contact phone number.';
                setChildErrors((prev) => ({ ...prev, [student._id]: nextErrors }));
                if (Object.keys(nextErrors).length > 0) return;
                saveChildMutation.mutate(student._id);
              }}
            >
              <Input
                label="Child's full name" required minLength={2} maxLength={100}
                error={cErr.fullName}
                value={vals.fullName}
                onChange={(e) => updateField('fullName', e.target.value)}
              />
              <Input
                label="Class" maxLength={20}
                value={vals.grade}
                onChange={(e) => updateField('grade', e.target.value)}
              />
              <div className="grid-2">
                <Input
                  label="Emergency contact name" required={!!vals.emergencyPhone} minLength={2} maxLength={80}
                  error={cErr.emergencyName}
                  value={vals.emergencyName}
                  onChange={(e) => updateField('emergencyName', e.target.value)}
                />
                <Input
                  label="Emergency contact phone" type="tel" required={!!vals.emergencyName} minLength={5} maxLength={30}
                  error={cErr.emergencyPhone}
                  value={vals.emergencyPhone}
                  onChange={(e) => updateField('emergencyPhone', e.target.value)}
                />
              </div>
              <Button
                variant="secondary"
                loading={saveChildMutation.isPending}
                type="submit"
                style={{ alignSelf: 'flex-start' }}
              >
                Save child details
              </Button>
            </form>
          </details>
        );
      })}

      <ChangePasswordCard />
    </div>
  );
}
