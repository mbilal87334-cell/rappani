import React, { useState, useEffect } from 'react';
import { X, MapPin, Navigation } from 'lucide-react';
import LocationMap from './LocationMap';
import toast from 'react-hot-toast';
import {
  TIRUNELVELI_AREAS,
  TIRUNELVELI_DISTRICT,
  TIRUNELVELI_STATE,
  isTirunelveliCoordinates,
  isTirunelveliDistrictName,
  isTirunelveliPincode,
} from './utils/tirunelveli';

interface Address {
  id?: string;
  fullName: string;
  mobile: string;
  altMobile: string;
  houseNo: string;
  street: string;
  landmark: string;
  country?: string;
  state: string;
  district: string;
  city: string;
  pincode: string;
  addressType: string;
  isDefault: boolean;
  lat?: number;
  lng?: number;
}

interface AddressFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (address: Address) => void;
  initialData?: Address | null;
}

export default function AddressFormModal({ isOpen, onClose, onSave, initialData }: AddressFormModalProps) {
  const [formData, setFormData] = useState<Address>({
    fullName: '',
    mobile: '',
    altMobile: '',
    houseNo: '',
    street: '',
    landmark: '',
    state: TIRUNELVELI_STATE,
    district: TIRUNELVELI_DISTRICT,
    city: '',
    pincode: '',
    addressType: 'Home',
    isDefault: false,
  });

  const [showMap, setShowMap] = useState(false);
  const [isFetchingPincode, setIsFetchingPincode] = useState(false);

  useEffect(() => {
    if (initialData) {
      setFormData({
        ...initialData,
        state: TIRUNELVELI_STATE,
        district: TIRUNELVELI_DISTRICT,
      });
    } else {
      setFormData({
        fullName: '',
        mobile: '',
        altMobile: '',
        houseNo: '',
        street: '',
        landmark: '',
        state: TIRUNELVELI_STATE,
        district: TIRUNELVELI_DISTRICT,
        city: '',
        pincode: '',
        addressType: 'Home',
        isDefault: false,
      });
    }
  }, [initialData, isOpen]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? (e.target as HTMLInputElement).checked : value,
    }));
  };

  const handlePincodeChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const pin = e.target.value.replace(/\D/g, '').slice(0, 6);
    setFormData(prev => ({ ...prev, pincode: pin }));

    if (pin.length === 6) {
      if (!isTirunelveliPincode(pin)) {
        toast.error('Delivery is available only inside Tirunelveli! Enter a Tirunelveli pincode (627xxx).');
        return;
      }
      setIsFetchingPincode(true);
      try {
        const res = await fetch(`https://api.postalpincode.in/pincode/${pin}`);
        const data = await res.json();
        if (data && data[0].Status === 'Success') {
          const postOffice = data[0].PostOffice[0];
          if (postOffice.District && !isTirunelveliDistrictName(postOffice.District)) {
            toast.error(`Sorry! Pincode ${pin} belongs to ${postOffice.District}. We deliver only inside Tirunelveli.`);
            return;
          }
          setFormData(prev => ({
            ...prev,
            state: TIRUNELVELI_STATE,
            district: TIRUNELVELI_DISTRICT,
            city: postOffice.Name || prev.city,
          }));
          toast.success('Tirunelveli location verified & auto-filled!');
        } else {
          toast.error('Invalid pincode or not found.');
        }
      } catch (err) {
        console.error(err);
      } finally {
        setIsFetchingPincode(false);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.fullName || formData.mobile.length !== 10 || !formData.houseNo || !formData.street || !formData.city || formData.pincode.length !== 6) {
      toast.error('Please fill all required fields correctly.');
      return;
    }
    if (!isTirunelveliPincode(formData.pincode)) {
      toast.error('Orders can only be saved for Tirunelveli pincodes (627xxx).');
      return;
    }
    if (formData.lat !== undefined && formData.lng !== undefined && !isTirunelveliCoordinates(formData.lat, formData.lng)) {
      toast.error('Selected map location must be inside Tirunelveli.');
      return;
    }
    onSave({
      ...formData,
      state: TIRUNELVELI_STATE,
      district: TIRUNELVELI_DISTRICT,
    });
  };

  if (!isOpen) return null;

  if (showMap) {
    return (
      <div className="fixed inset-0 z-[100] bg-white flex flex-col">
        <LocationMap
          restrictToTirunelveli
          onCancel={() => setShowMap(false)}
          onConfirm={(addressStr, lat, lng) => {
            setFormData(prev => ({
              ...prev,
              street: addressStr || prev.street,
              district: TIRUNELVELI_DISTRICT,
              state: TIRUNELVELI_STATE,
              lat,
              lng,
            }));
            setShowMap(false);
            toast.success('Tirunelveli location pinned successfully!');
          }}
        />
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl relative my-8" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 bg-white border-b border-neutral-100 p-4 flex justify-between items-center rounded-t-2xl z-10">
          <div>
            <h2 className="text-xl font-bold text-neutral-800">{initialData ? 'Edit Address' : 'Add New Address'}</h2>
            <p className="text-xs font-semibold text-emerald-700 mt-0.5">📍 Delivery Available Only Inside Tirunelveli</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-neutral-100 rounded-full transition-colors"><X className="w-5 h-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Map Pinning Section */}
          <div className="bg-gold-50 p-4 rounded-xl border border-gold-200 flex items-center justify-between cursor-pointer hover:bg-gold-100 transition" onClick={() => setShowMap(true)}>
            <div className="flex items-center gap-3">
              <div className="bg-white p-2 rounded-full shadow-sm text-gold-600"><MapPin className="w-5 h-5" /></div>
              <div>
                <p className="font-bold text-neutral-800 text-sm">Pin Location in Tirunelveli</p>
                <p className="text-xs text-neutral-500">Auto-fill address using Google Maps / GPS</p>
              </div>
            </div>
            <Navigation className="w-5 h-5 text-gold-600" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-neutral-500 uppercase mb-1">Full Name *</label>
              <input type="text" name="fullName" value={formData.fullName} onChange={handleChange} className="w-full bg-stone-50 border border-neutral-200 rounded-lg py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-gold-500/50" placeholder="Enter full name" required />
            </div>
            <div>
              <label className="block text-xs font-bold text-neutral-500 uppercase mb-1">Mobile Number *</label>
              <input type="tel" name="mobile" value={formData.mobile} onChange={handleChange} maxLength={10} className="w-full bg-stone-50 border border-neutral-200 rounded-lg py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-gold-500/50" placeholder="10-digit mobile number" required />
            </div>
            <div>
              <label className="block text-xs font-bold text-neutral-500 uppercase mb-1">Tirunelveli Pincode *</label>
              <div className="relative">
                <input type="text" name="pincode" value={formData.pincode} onChange={handlePincodeChange} maxLength={6} className="w-full bg-stone-50 border border-neutral-200 rounded-lg py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-gold-500/50" placeholder="e.g. 627005" required />
                {isFetchingPincode && <div className="absolute right-3 top-3 w-4 h-4 border-2 border-gold-500 border-t-transparent rounded-full animate-spin"></div>}
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-neutral-500 uppercase mb-1">Alternate Mobile (Optional)</label>
              <input type="tel" name="altMobile" value={formData.altMobile} onChange={handleChange} maxLength={10} className="w-full bg-stone-50 border border-neutral-200 rounded-lg py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-gold-500/50" placeholder="Alternate number" />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-neutral-500 uppercase mb-1">House No / Flat / Building *</label>
              <input type="text" name="houseNo" value={formData.houseNo} onChange={handleChange} className="w-full bg-stone-50 border border-neutral-200 rounded-lg py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-gold-500/50" placeholder="e.g. 21B, Royal Plaza" required />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-neutral-500 uppercase mb-1">Street / Area / Locality *</label>
              <input type="text" name="street" value={formData.street} onChange={handleChange} className="w-full bg-stone-50 border border-neutral-200 rounded-lg py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-gold-500/50" placeholder="e.g. Kottikulam Road, Melapalayam" required />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-neutral-500 uppercase mb-1">Landmark (Optional)</label>
              <input type="text" name="landmark" value={formData.landmark} onChange={handleChange} className="w-full bg-stone-50 border border-neutral-200 rounded-lg py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-gold-500/50" placeholder="e.g. Near Rappani Bazar" />
            </div>

            {/* Locked District & Area Inside Tirunelveli (No Country / Other States) */}
            <div>
              <label className="block text-xs font-bold text-neutral-500 uppercase mb-1">District *</label>
              <input
                type="text"
                name="district"
                value={TIRUNELVELI_DISTRICT}
                readOnly
                className="w-full bg-emerald-50/70 border border-emerald-200 rounded-lg py-3 px-4 text-sm font-bold text-emerald-900 cursor-not-allowed outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-neutral-500 uppercase mb-1">Area / Town in Tirunelveli *</label>
              <select
                name="city"
                value={TIRUNELVELI_AREAS.includes(formData.city) ? formData.city : ''}
                onChange={(e) => setFormData(prev => ({ ...prev, city: e.target.value }))}
                className="w-full bg-stone-50 border border-neutral-200 rounded-lg py-3 px-4 text-sm focus:outline-none focus:ring-2 focus:ring-gold-500/50"
              >
                <option value="">Select Area or type below</option>
                {TIRUNELVELI_AREAS.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              <input
                type="text"
                name="city"
                value={formData.city}
                onChange={handleChange}
                placeholder="Or enter Tirunelveli town / locality"
                required
                className="mt-2 w-full bg-stone-50 border border-neutral-200 rounded-lg py-2.5 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-gold-500/50"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-neutral-500 uppercase mb-2">Address Type</label>
            <div className="flex gap-4">
              {['Home', 'Work', 'Other'].map(type => (
                <label key={type} className={`flex-1 py-2 px-4 rounded-xl border text-center cursor-pointer transition ${formData.addressType === type ? 'border-gold-500 bg-gold-50 text-gold-700 font-bold' : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50'}`}>
                  <input type="radio" name="addressType" value={type} checked={formData.addressType === type} onChange={handleChange} className="hidden" />
                  {type}
                </label>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer mt-4">
            <input type="checkbox" name="isDefault" checked={formData.isDefault} onChange={handleChange} className="w-4 h-4 text-gold-600 rounded focus:ring-gold-500" />
            <span className="text-sm font-medium text-neutral-700">Make this my default address</span>
          </label>

          <div className="sticky bottom-0 bg-white pt-4 pb-2 border-t border-neutral-100 flex gap-3 mt-6">
            <button type="button" onClick={onClose} className="flex-1 py-3 rounded-xl font-bold text-neutral-600 bg-neutral-100 hover:bg-neutral-200 transition">Cancel</button>
            <button type="submit" className="flex-1 py-3 rounded-xl font-bold text-white bg-black hover:bg-neutral-800 transition shadow-lg shadow-black/20">Save Address</button>
          </div>
        </form>
      </div>
    </div>
  );
}
